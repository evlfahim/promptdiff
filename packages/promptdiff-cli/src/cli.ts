#!/usr/bin/env node
import { coreInfo } from 'promptdiff-core';

const args = process.argv.slice(2);
const cmd = args[0];

if (cmd === '--version' || cmd === '-v') {
  console.log(coreInfo().version);
} else if (cmd === '--help' || cmd === '-h' || !cmd) {
  console.log('Usage: promptdiff <command> [options]\n\nCommands:\n  --version   Show version\n  --help      Show this help');
} else {
  console.error(`Unknown command: ${cmd}`);
  process.exit(2);
}
