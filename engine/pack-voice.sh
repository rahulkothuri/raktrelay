#!/bin/sh
# Uploads the voice helper and prints its key, for the VoiceCode parameter. Usage: engine/pack-voice.sh BUCKET
set -e
cd "$(dirname "$0")/voice-dist"
key="voice/$(shasum -a 256 app.js | cut -c1-16).zip"
printf '{"name":"raktrelay-voice","private":true,"engines":{"node":">=22"}}' > package.json
chmod 644 app.js package.json; rm -f voice.zip; zip -qX voice.zip app.js package.json
aws s3 cp --only-show-errors voice.zip "s3://$1/$key" >&2
echo "$key"
