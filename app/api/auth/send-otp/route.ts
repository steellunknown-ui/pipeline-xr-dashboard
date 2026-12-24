import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { sendOtpEmail } from '@/lib/sendEmail';
import {
  RATE_LIMIT_RULES,
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from '@/lib/rate-limit';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

export async function POST(request: NextRequest) {
  try {
    const { email } = await request.json();

    if (!email) {
      return NextResponse.json({ error: 'Email is required' }, { status: 400 });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const ipCheck = checkRateLimit(getClientIp(request), RATE_LIMIT_RULES.otpPerIp);
    if (!ipCheck.allowed) {
      return rateLimitResponse(ipCheck, 'Too many verification code requests. Please wait before trying again.');
    }
    const emailCheck = checkRateLimit(normalizedEmail, RATE_LIMIT_RULES.otpPerEmail);
    if (!emailCheck.allowed) {
      return rateLimitResponse(emailCheck, 'A verification code was recently sent. Please wait before requesting another.');
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    // Set expiry to 10 minutes from now
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    // Store OTP in database
    const { error: dbError } = await supabase
      .from('reset_otps')
      .insert({
        email,
        otp_code: otp,
        expires_at: expiresAt,
        used: false,
      });

    if (dbError) {
      console.error('Database error:', dbError);
      return NextResponse.json({ error: `Failed to generate OTP: ${dbError.message}` }, { status: 500 });
    }

    const emailResult = await sendOtpEmail(email, otp);

    if (!emailResult.success) {
      console.error('Failed to send OTP email:', emailResult.error);
      return NextResponse.json(
        { error: 'Failed to deliver OTP email. Please try again.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, message: 'OTP sent successfully' });
  } catch (error) {
    console.error('Send OTP error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
