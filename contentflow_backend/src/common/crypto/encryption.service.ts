import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  decryptJsonSecret,
  decryptSecret,
  encryptJsonSecret,
  encryptSecret,
} from '../utils/secret-cipher.util.js';

@Injectable()
export class EncryptionService {
  private readonly encryptionKey: string;

  constructor(configService: ConfigService) {
    const key = configService.get<string>('encryption.tokenKey');
    if (!key) {
      throw new Error('encryption.tokenKey is not configured.');
    }
    this.encryptionKey = key;
  }

  encrypt(plaintext: string): string {
    return encryptSecret(plaintext, this.encryptionKey);
  }

  decrypt(ciphertext: string): string {
    return decryptSecret(ciphertext, this.encryptionKey);
  }

  encryptJson<T>(value: T): string {
    return encryptJsonSecret(value, this.encryptionKey);
  }

  decryptJson<T>(ciphertext: string): T {
    return decryptJsonSecret<T>(ciphertext, this.encryptionKey);
  }
}
