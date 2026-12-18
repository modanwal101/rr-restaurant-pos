import nodemailer from 'nodemailer';

interface SendResetEmailParams {
  to: string;
  resetUrl: string;
}

export const sendResetEmail = async ({ to, resetUrl }: SendResetEmailParams): Promise<void> => {
  const user = process.env.EMAIL_USER?.trim();
  const pass = process.env.EMAIL_PASS?.replace(/\s+/g, '');

  if (!user || !pass) {
    throw new Error('EMAIL_USER ya EMAIL_PASS server/.env mein set nahi hai');
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: process.env.EMAIL_FROM || `RR Restaurant POS <${user}>`,
    to,
    subject: 'Reset your password',
    text: `Password reset karne ke liye is link par click karein (15 minutes tak valid hai): ${resetUrl}`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #111827;">
        <h2 style="margin-bottom: 8px;">Reset Your Password</h2>
        <p>Aapne password reset request kiya hai. Naya password set karne ke liye neeche button par click karein (ye link 15 minutes tak valid hai):</p>
        <p style="margin: 20px 0;">
          <a
            href="${resetUrl}"
            style="background: #ea580c; color: #ffffff; padding: 10px 18px; border-radius: 8px; text-decoration: none; font-weight: 600;"
          >
            Reset Password
          </a>
        </p>
        <p style="font-size: 13px; color: #6b7280;">
          Agar ye request aapne nahi kiya hai, toh is email ko ignore kar dein.
        </p>
      </div>
    `,
  });
};