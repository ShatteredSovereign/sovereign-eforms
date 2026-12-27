#!/usr/bin/env node
/**
 * Executable CLI entrypoint for sovereign-eforms (sef).
 */
import { runCli } from './main.ts';
import { holdUiUntilSignal, isUiCommand } from './ui-launch.ts';

const argv = process.argv.slice(2);
const code = await runCli(argv);
if (code !== 0) {
  process.exitCode = code;
} else if (isUiCommand(argv)) {
  await holdUiUntilSignal();
}
