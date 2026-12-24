import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { verifyScopedToken } from '@/lib/crypto';

export async function POST(request: NextRequest) {
  try {
    const { email, newPassword, resetToken } = await request.json();

    if (!email || !newPassword || !resetToken) {
      return NextResponse.json(
        { error: 'Email, new password, and verified reset token are required' },
        { status: 400 }
      );
    }

    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters' },
        { status: 400 }
      );
    }

    const verified = verifyScopedToken<{ purpose: string; email: string }>(resetToken);
    if (!verified || verified.purpose !== 'password_reset' || verified.email !== email) {
      return NextResponse.json(
        { error: 'Invalid or expired reset authorization. Please verify your OTP again.' },
        { status: 401 }
      );
    }

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const { data: usersData, error: getUserError } = await supabaseAdmin.auth.admin.listUsers();
    if (getUserError) {
      return NextResponse.json({ error: 'Failed to find user' }, { status: 500 });
    }

    const user = usersData.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
      password: newPassword,
    });

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    await supabaseAdmin
      .from('reset_otps')
      .update({ used: true })
      .eq('email', email);

    return NextResponse.json({
      success: true,
      message: 'Password reset successful',
    });
  } catch (error) {
    console.error('Reset password error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
