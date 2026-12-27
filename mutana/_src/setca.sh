#!/bin/bash
# bash setca.sh <CA>   (no argument clears it)
cd /home/claude/luca && echo "export const CA = '$1';" > src/ca.js && node build.mjs
