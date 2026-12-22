// Swap this object for a real SMS provider in production
export const otpSender = {
  async send(phone, code) {
    if (process.env.NODE_ENV !== 'production') console.log(`OTP for ***${phone.slice(-3)}: ${code}`);
  }
};
