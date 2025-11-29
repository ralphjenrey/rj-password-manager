// Encryption key - In production, this should be stored securely (env variable)
// Each user could have their own encryption key derived from their PIN
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || "your-32-character-secret-key!!"

// Prefix to identify encrypted passwords
const ENCRYPTED_PREFIX = "enc:"

/**
 * Simple Base64 encoding/decoding with XOR cipher
 * For production, consider using a more robust encryption library
 */

/**
 * Check if a password is already encrypted
 */
export function isEncrypted(password: string): boolean {
  return password.startsWith(ENCRYPTED_PREFIX)
}

/**
 * Generate a key from the encryption key
 */
function getKeyBytes(): number[] {
  const keyBytes: number[] = []
  for (let i = 0; i < ENCRYPTION_KEY.length; i++) {
    keyBytes.push(ENCRYPTION_KEY.charCodeAt(i))
  }
  return keyBytes
}

/**
 * Encrypt a password using XOR cipher with Base64 encoding
 */
export function encryptPassword(password: string): string {
  if (!password) return password
  if (isEncrypted(password)) return password // Already encrypted

  try {
    const keyBytes = getKeyBytes()
    const passwordBytes: number[] = []
    
    // XOR each byte of password with key
    for (let i = 0; i < password.length; i++) {
      const passwordByte = password.charCodeAt(i)
      const keyByte = keyBytes[i % keyBytes.length]
      passwordBytes.push(passwordByte ^ keyByte)
    }
    
    // Convert to base64
    const encrypted = btoa(String.fromCharCode(...passwordBytes))
    
    return ENCRYPTED_PREFIX + encrypted
  } catch (error) {
    console.error("Encryption error:", error)
    throw new Error("Failed to encrypt password")
  }
}

/**
 * Decrypt a password using XOR cipher with Base64 decoding
 */
export function decryptPassword(encryptedPassword: string): string {
  if (!encryptedPassword) return encryptedPassword
  
  // If not encrypted, return as is (backward compatibility)
  if (!isEncrypted(encryptedPassword)) {
    return encryptedPassword
  }

  try {
    // Remove the prefix
    const withoutPrefix = encryptedPassword.substring(ENCRYPTED_PREFIX.length)
    
    // Decode from base64
    const decoded = atob(withoutPrefix)
    const encryptedBytes: number[] = []
    for (let i = 0; i < decoded.length; i++) {
      encryptedBytes.push(decoded.charCodeAt(i))
    }
    
    const keyBytes = getKeyBytes()
    const decryptedBytes: number[] = []
    
    // XOR each byte with key to decrypt
    for (let i = 0; i < encryptedBytes.length; i++) {
      const encryptedByte = encryptedBytes[i]
      const keyByte = keyBytes[i % keyBytes.length]
      decryptedBytes.push(encryptedByte ^ keyByte)
    }
    
    // Convert bytes back to string
    const decrypted = String.fromCharCode(...decryptedBytes)
    
    return decrypted
  } catch (error) {
    console.error("Decryption error:", error)
    throw new Error("Failed to decrypt password")
  }
}

/**
 * Batch decrypt passwords (for displaying in UI)
 */
export function decryptPasswords<T extends { password: string }>(passwords: T[]): T[] {
  return passwords.map(pwd => ({
    ...pwd,
    password: decryptPassword(pwd.password)
  }))
}
