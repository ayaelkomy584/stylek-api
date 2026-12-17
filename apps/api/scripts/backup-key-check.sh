#!/bin/sh
# Does the backup key decrypt a file? Runs locally, never over the network.
#
#   scripts/backup-key-check.sh [key-file] [dump-file]
#
# With no arguments it checks the working key against the newest dump: it
# decrypts the newest .enc and compares it with the .sql.gz it came from. Pass a
# key file to check a different key. Exit 0 means pass, 1 means fail, and the
# only things printed are those words and the file names.
set -eu
KEY=${1:-/downloads/backups/stylek-backup.key}
DUMP=${2:-$(ls -1t /downloads/backups/*.sql.gz 2>/dev/null | head -1 || true)}
if [ ! -f "$KEY" ]; then echo "FAIL: no key file at $KEY"; exit 1; fi
if [ -z "$DUMP" ] || [ ! -f "$DUMP" ]; then echo "FAIL: no dump to check"; exit 1; fi
ENC="$DUMP.enc"
if [ ! -f "$ENC" ]; then echo "FAIL: no ciphertext at $ENC"; exit 1; fi
TMP=$(mktemp)
trap 'rm -f "$TMP"' EXIT
if ! openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in "$ENC" -out "$TMP" -pass "file:$KEY" 2>/dev/null; then
  echo "FAIL: the key does not decrypt $ENC"; exit 1
fi
if cmp -s "$TMP" "$DUMP"; then
  echo "PASS: $(basename "$KEY") decrypts $(basename "$ENC") to the dump it came from"
  exit 0
fi
echo "FAIL: decrypted, but the result is not the dump"; exit 1
