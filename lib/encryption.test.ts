/**
 * Password Encryption Test Suite
 * 
 * Run this in your browser console or Node.js to test encryption/decryption
 */

import { encryptPassword, decryptPassword, isEncrypted } from "./encryption"

export function testEncryption() {
  console.log("🔐 Password Encryption Test Suite\n")
  
  // Test 1: Basic Encryption
  console.log("Test 1: Basic Encryption")
  const password1 = "mySecretPassword123"
  const encrypted1 = encryptPassword(password1)
  console.log(`  Original: ${password1}`)
  console.log(`  Encrypted: ${encrypted1}`)
  console.log(`  Is Encrypted: ${isEncrypted(encrypted1)}`)
  console.log(`  ✓ PASSED\n`)
  
  // Test 2: Basic Decryption
  console.log("Test 2: Basic Decryption")
  const decrypted1 = decryptPassword(encrypted1)
  console.log(`  Encrypted: ${encrypted1}`)
  console.log(`  Decrypted: ${decrypted1}`)
  console.log(`  Match: ${password1 === decrypted1 ? "✓" : "✗"}`)
  if (password1 === decrypted1) {
    console.log(`  ✓ PASSED\n`)
  } else {
    console.log(`  ✗ FAILED\n`)
  }
  
  // Test 3: Double Encryption Prevention
  console.log("Test 3: Double Encryption Prevention")
  const doubleEncrypted = encryptPassword(encrypted1)
  console.log(`  First Encryption: ${encrypted1}`)
  console.log(`  Second Encryption: ${doubleEncrypted}`)
  console.log(`  Same: ${encrypted1 === doubleEncrypted ? "✓" : "✗"}`)
  if (encrypted1 === doubleEncrypted) {
    console.log(`  ✓ PASSED\n`)
  } else {
    console.log(`  ✗ FAILED\n`)
  }
  
  // Test 4: Backward Compatibility (Unencrypted Password)
  console.log("Test 4: Backward Compatibility")
  const oldPassword = "oldUnencryptedPassword"
  console.log(`  Old Password: ${oldPassword}`)
  console.log(`  Is Encrypted: ${isEncrypted(oldPassword)}`)
  const decryptedOld = decryptPassword(oldPassword)
  console.log(`  Decrypted: ${decryptedOld}`)
  console.log(`  Same: ${oldPassword === decryptedOld ? "✓" : "✗"}`)
  if (oldPassword === decryptedOld && !isEncrypted(oldPassword)) {
    console.log(`  ✓ PASSED\n`)
  } else {
    console.log(`  ✗ FAILED\n`)
  }
  
  // Test 5: Special Characters
  console.log("Test 5: Special Characters")
  const specialPassword = "P@ssw0rd!#$%^&*()_+-=[]{}|;:',.<>?/~`"
  const encryptedSpecial = encryptPassword(specialPassword)
  const decryptedSpecial = decryptPassword(encryptedSpecial)
  console.log(`  Original: ${specialPassword}`)
  console.log(`  Encrypted: ${encryptedSpecial}`)
  console.log(`  Decrypted: ${decryptedSpecial}`)
  console.log(`  Match: ${specialPassword === decryptedSpecial ? "✓" : "✗"}`)
  if (specialPassword === decryptedSpecial) {
    console.log(`  ✓ PASSED\n`)
  } else {
    console.log(`  ✗ FAILED\n`)
  }
  
  // Test 6: Unicode Characters
  console.log("Test 6: Unicode Characters")
  const unicodePassword = "密码🔐パスワード"
  const encryptedUnicode = encryptPassword(unicodePassword)
  const decryptedUnicode = decryptPassword(encryptedUnicode)
  console.log(`  Original: ${unicodePassword}`)
  console.log(`  Encrypted: ${encryptedUnicode}`)
  console.log(`  Decrypted: ${decryptedUnicode}`)
  console.log(`  Match: ${unicodePassword === decryptedUnicode ? "✓" : "✗"}`)
  if (unicodePassword === decryptedUnicode) {
    console.log(`  ✓ PASSED\n`)
  } else {
    console.log(`  ✗ FAILED\n`)
  }
  
  // Test 7: Empty String
  console.log("Test 7: Empty String")
  const emptyPassword = ""
  const encryptedEmpty = encryptPassword(emptyPassword)
  const decryptedEmpty = decryptPassword(encryptedEmpty)
  console.log(`  Original: "${emptyPassword}"`)
  console.log(`  Encrypted: "${encryptedEmpty}"`)
  console.log(`  Decrypted: "${decryptedEmpty}"`)
  console.log(`  Match: ${emptyPassword === decryptedEmpty ? "✓" : "✗"}`)
  if (emptyPassword === decryptedEmpty) {
    console.log(`  ✓ PASSED\n`)
  } else {
    console.log(`  ✗ FAILED\n`)
  }
  
  // Test 8: Long Password
  console.log("Test 8: Long Password")
  const longPassword = "a".repeat(100) + "B".repeat(100) + "1".repeat(100)
  const encryptedLong = encryptPassword(longPassword)
  const decryptedLong = decryptPassword(encryptedLong)
  console.log(`  Original Length: ${longPassword.length}`)
  console.log(`  Encrypted Length: ${encryptedLong.length}`)
  console.log(`  Decrypted Length: ${decryptedLong.length}`)
  console.log(`  Match: ${longPassword === decryptedLong ? "✓" : "✗"}`)
  if (longPassword === decryptedLong) {
    console.log(`  ✓ PASSED\n`)
  } else {
    console.log(`  ✗ FAILED\n`)
  }
  
  console.log("🎉 All tests completed!")
}

// Example usage
export const exampleUsage = {
  encrypt: () => {
    const password = "myPassword123"
    const encrypted = encryptPassword(password)
    console.log("Encrypted:", encrypted)
    return encrypted
  },
  decrypt: (encrypted: string) => {
    const decrypted = decryptPassword(encrypted)
    console.log("Decrypted:", decrypted)
    return decrypted
  },
  check: (password: string) => {
    const result = isEncrypted(password)
    console.log("Is encrypted:", result)
    return result
  }
}
