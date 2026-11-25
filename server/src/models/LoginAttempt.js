import mongoose from 'mongoose';

const loginAttemptSchema = new mongoose.Schema({
  username: { type: String, required: true },
  ip: String,
  createdAt: { type: Date, default: Date.now, expires: '15m' },
});

loginAttemptSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

export const LoginAttempt = mongoose.model('LoginAttempt', loginAttemptSchema);
