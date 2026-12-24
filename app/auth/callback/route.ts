import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { encryptSecret } from '@/lib/crypto'
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  createSessionExpiryToken,
  getSessionCookieOptions,
} from '@/lib/session-timeout'

function sanitizeRedirectPath(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return '/dashboard'
  const decoded = raw.startsWith('%2F') ? decodeURIComponent(raw) : raw
  if (decoded.startsWith('/') && !decoded.startsWith('//')) {
    return decoded
  }
  return '/dashboard'
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const redirect = requestUrl.searchParams.get('redirect')
  const origin = requestUrl.origin

  const cookieStore = await cookies()
  const stagedCookies: Array<{ name: string; value: string; options: CookieOptions }> = []
  let authenticatedUserId: string | null = null

  if (code) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          get(name: string) { return cookieStore.get(name)?.value },
          set(name: string, value: string, options: CookieOptions) {
            cookieStore.set({ name, value, ...options })
            stagedCookies.push({ name, value, options })
          },
          remove(name: string, options: CookieOptions) {
            cookieStore.set({ name, value: '', ...options })
            stagedCookies.push({ name, value: '', options: { ...options, maxAge: 0 } })
          },
        },
      }
    )

    const { data } = await supabase.auth.exchangeCodeForSession(code)

    if (data?.session?.user) {
      authenticatedUserId = data.session.user.id
    }

    // Save GitHub token to user_profiles so AI Fix works for all users
    if (data?.session?.provider_token && data.session.user) {
      const user = data.session.user
      const providerToken = data.session.provider_token
      const identity = user.identities?.find((id: any) => id.provider === 'github')

      if (identity) {
        const adminClient = createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.SUPABASE_SERVICE_ROLE_KEY!
        )
        await adminClient.from('user_profiles').upsert({
          id: user.id,
          github_access_token: encryptSecret(providerToken),
          github_username: identity.identity_data?.user_name || identity.identity_data?.login,
          github_avatar_url: identity.identity_data?.avatar_url,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'id' })
      }
    }
  }

  const githubReturnUrl = cookieStore.get('github_return_url')?.value
  const authRedirectCookie = cookieStore.get('pxr_auth_redirect')?.value
  const redirectUrl = sanitizeRedirectPath(githubReturnUrl || redirect || authRedirectCookie || '/dashboard')

  const response = NextResponse.redirect(`${origin}${redirectUrl}`)

  for (const c of stagedCookies) {
    response.cookies.set(c.name, c.value, c.options)
  }

  if (authenticatedUserId) {
    const expToken = await createSessionExpiryToken(authenticatedUserId, SESSION_TTL_SECONDS)
    response.cookies.set(SESSION_COOKIE_NAME, expToken, getSessionCookieOptions(SESSION_TTL_SECONDS))
  }

  if (githubReturnUrl) {
    response.cookies.set('github_return_url', '', { path: '/', maxAge: 0 })
  }
  if (authRedirectCookie) {
    response.cookies.set('pxr_auth_redirect', '', { path: '/', maxAge: 0 })
  }

  return response
}
