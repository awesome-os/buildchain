/**
 * @file buildchain/toolchain/clang-cross.mts
 * @description Legacy OS Host Bootstrap cross-compiler powered purely by
 * **Clang + LLD** and our minimal freestanding sysroot (`sysroot/include/`).
 * Runs on standard Windows, Linux, and macOS Node.js — zero Zig, zero EDK2.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type CrossTarget =
  | 'uefi-x86_64'
  | 'uefi-aarch64'
  | 'linux-x86_64'
  | 'linux-aarch64'
  | 'win32-x86_64'
  | 'darwin-arm64';

export interface ClangCrossPlan {
  target: CrossTarget;
  clangBin: string;
  args: string[];
  outputPath: string;
}

const here = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_SYSROOT_INCLUDE = join(here, 'sysroot', 'include');

export function resolveClangBinary(): string {
  const candidates = [
    process.env.CLANG_BIN,
    'C:\\Program Files\\LLVM\\bin\\clang.exe',
    '/usr/bin/clang',
    '/opt/homebrew/opt/llvm/bin/clang',
  ].filter((p): p is string => Boolean(p));
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return 'clang';
}

export function buildClangCrossPlan(opts: {
  target: CrossTarget;
  sources: string[];
  outputPath: string;
  includeDirs?: string[];
  sysrootInclude?: string;
  entry?: string;
  clangBin?: string;
}): ClangCrossPlan {
  const clangBin = opts.clangBin ?? resolveClangBinary();
  const sysrootInclude = resolve(opts.sysrootInclude ?? DEFAULT_SYSROOT_INCLUDE);
  const includes = (opts.includeDirs ?? []).flatMap((d) => ['-I', resolve(d)]);
  const out = resolve(opts.outputPath);

  if (opts.target === 'uefi-x86_64' || opts.target === 'uefi-aarch64') {
    const triple = opts.target === 'uefi-x86_64' ? 'x86_64-unknown-windows' : 'aarch64-unknown-windows';
    const archFlags = opts.target === 'uefi-x86_64' ? ['-mno-red-zone'] : [];
    const entry = opts.entry ?? 'efi_main';
    return {
      target: opts.target,
      clangBin,
      outputPath: out,
      args: [
        `--target=${triple}`,
        '-std=c11',
        '-O2',
        '-ffreestanding',
        '-fno-stack-protector',
        '-fno-stack-check',
        '-fshort-wchar',
        ...archFlags,
        '-nostdlib',
        '-isystem',
        sysrootInclude,
        ...includes,
        ...opts.sources.map((s) => resolve(s)),
        '-fuse-ld=lld-link',
        `-Wl,-entry:${entry}`,
        '-Wl,-subsystem:efi_application',
        '-o',
        out,
      ],
    };
  }

  const tripleMap: Record<Exclude<CrossTarget, 'uefi-x86_64' | 'uefi-aarch64'>, string> = {
    'linux-x86_64': 'x86_64-unknown-linux-gnu',
    'linux-aarch64': 'aarch64-unknown-linux-gnu',
    'win32-x86_64': 'x86_64-pc-windows-msvc',
    'darwin-arm64': 'arm64-apple-darwin',
  };

  return {
    target: opts.target,
    clangBin,
    outputPath: out,
    args: [
      `--target=${tripleMap[opts.target]}`,
      '-std=c11',
      '-O2',
      '-isystem',
      sysrootInclude,
      ...includes,
      ...opts.sources.map((s) => resolve(s)),
      opts.target === 'win32-x86_64' ? '-fuse-ld=lld-link' : '-fuse-ld=lld',
      '-o',
      out,
    ],
  };
}

export function isValidPe32PlusImage(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 64 && bytes[0] === 0x4d && bytes[1] === 0x5a;
}

export function runClangCrossBuild(plan: ClangCrossPlan): { outputPath: string; bytes: Uint8Array } {
  mkdirSync(dirname(plan.outputPath), { recursive: true });
  execFileSync(plan.clangBin, plan.args, { stdio: 'inherit', windowsHide: true });
  const buf = readFileSync(plan.outputPath);
  return {
    outputPath: plan.outputPath,
    bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
  };
}
