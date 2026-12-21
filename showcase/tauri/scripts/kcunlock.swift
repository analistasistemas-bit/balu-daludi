// Unlocks a keychain with a password read from stdin, so the password is never on a command line (other users can
// read command lines with ps), in a file or on the screen. mac-signing-setup.sh compiles it on demand into
// ~/.config/daludi-balu/kcunlock and pipes the signing keychain's password into it.
//
//   kcunlock <keychain path> < hex-password
//
// stdin: the password's bytes as hex (what mac-signing-setup.sh saves in the login keychain, so any character
// survives). Exit 0: unlocked; 1: wrong password; 2: any other error (bad input, no keychain there, ...).
// It never prints the password.
import Foundation
import Security

func fail(_ message: String) -> Never {
  FileHandle.standardError.write(("kcunlock: " + message + "\n").data(using: .utf8)!)
  exit(2)
}

func nibble(_ c: UInt8) -> UInt8? {
  switch c {
  case 0x30...0x39: return c - 0x30
  case 0x61...0x66: return c - 0x61 + 10
  case 0x41...0x46: return c - 0x41 + 10
  default: return nil
  }
}

let args = CommandLine.arguments
if args.count != 2 { fail("usage: kcunlock <keychain path> < hex-password") }

var hex = [UInt8](FileHandle.standardInput.readDataToEndOfFile())
while let last = hex.last, last == 0x0a || last == 0x0d || last == 0x20 { hex.removeLast() }
if hex.isEmpty { fail("no password on stdin") }
if hex.count % 2 != 0 { fail("stdin is not hex") }

var password = [UInt8]()
password.reserveCapacity(hex.count / 2)
var i = 0
while i < hex.count {
  guard let high = nibble(hex[i]), let low = nibble(hex[i + 1]) else { fail("stdin is not hex") }
  password.append(high << 4 | low)
  i += 2
}
for j in hex.indices { hex[j] = 0 }

var keychain: SecKeychain?
var status = SecKeychainOpen(args[1], &keychain)
if status != errSecSuccess || keychain == nil { fail("can't open \(args[1]) (OSStatus \(status))") }

status = password.withUnsafeBufferPointer { buf in
  SecKeychainUnlock(keychain, UInt32(buf.count), buf.baseAddress, true)
}
for j in password.indices { password[j] = 0 }

if status == errSecSuccess { exit(0) }
if status == errSecAuthFailed { exit(1) }
let why = (SecCopyErrorMessageString(status, nil) as String?) ?? "OSStatus \(status)"
fail("can't unlock \(args[1]): \(why)")
