import bcrypt from 'bcrypt';
import crypto from 'crypto';

const hashPassword = async (password: string): Promise<string> => {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
};


const isPasswordValid = async (password: string, hash: string): Promise<boolean> => {
  return bcrypt.compare(password, hash);
};

const generateDefaultPassword = (): string => {
  const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let suffix = '';
  for (let index = 0; index < 10; index += 1) {
    suffix += characters[crypto.randomInt(characters.length)];
  }
  return `Laundo${suffix}!`;
};

export default {
  hashPassword,
  isPasswordValid,
  generateDefaultPassword,
};