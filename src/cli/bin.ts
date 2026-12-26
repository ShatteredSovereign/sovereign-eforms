#!/usr/bin/env node
/**
 * Executable CLI entrypoint for sovereign-eforms (sef).
 */
import { runCli } from './main.ts';

const code = await runCli(process.argv.slice(2));
if (code !== 0) {
  process.exitCode = code;
}
