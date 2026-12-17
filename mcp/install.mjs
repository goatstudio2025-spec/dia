#!/usr/bin/env node
/* Устанавливает MCP-сервер «Диа» и скилл dia в конфиг агента (FreePi / pi).
   Запуск: node mcp/install.mjs  [--agent-dir <путь>] */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const SERVER_ENTRY = path.join(__dirname, 'server.mjs');
const SKILL_SRC = path.join(PROJECT_ROOT, 'skill', 'dia');

function pickAgentDir() {
  const idx = process.argv.indexOf('--agent-dir');
  if (idx >= 0 && process.argv[idx + 1]) return path.resolve(process.argv[idx + 1]);
  if (process.env.PI_CODING_AGENT_DIR) return path.resolve(process.env.PI_CODING_AGENT_DIR);
  const home = os.homedir();
  const candidates = [path.join(home, '.free-pi', 'agent'), path.join(home, '.pi', 'agent')];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return candidates[0];
}

const agentDir = pickAgentDir();
const mcpPath = path.join(agentDir, 'mcp.json');
const skillDir = path.join(agentDir, 'skills', 'dia');

// 1. MCP-сервер в mcp.json (аккуратно, с резервной копией)
fs.mkdirSync(agentDir, { recursive: true });
let cfg = { mcpServers: {} };
if (fs.existsSync(mcpPath)) {
  const raw = fs.readFileSync(mcpPath, 'utf8');
  fs.writeFileSync(mcpPath + '.dia.bak', raw, 'utf8');
  try {
    cfg = JSON.parse(raw);
  } catch (e) {
    const bad = mcpPath + '.invalid-' + Date.now();
    fs.copyFileSync(mcpPath, bad);
    console.warn('mcp.json не разобран (' + e.message + '), копия сохранена: ' + bad);
    cfg = { mcpServers: {} };
  }
}
if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) cfg = { mcpServers: {} };
if (!cfg.mcpServers || typeof cfg.mcpServers !== 'object' || Array.isArray(cfg.mcpServers)) cfg.mcpServers = {};

const entry = {
  command: process.execPath,
  args: [SERVER_ENTRY],
  description: '«Диа»: создание и проверка схем и графиков, рендер в SVG/PNG, файлы диаграмм (Документы\\Диа) и открытие в настольном приложении',
  exposure: 'codemode',
  timeout: 120,
  env: { DIA_DIR: path.join(os.homedir(), 'Documents', 'Диа') },
};
const existed = !!cfg.mcpServers.dia;
cfg.mcpServers.dia = entry;
fs.writeFileSync(mcpPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');

// 2. Скилл в <agent-dir>/skills/dia
if (!fs.existsSync(path.join(SKILL_SRC, 'SKILL.md'))) throw new Error('Не найден исходник скилла: ' + SKILL_SRC);
function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}
try { fs.rmSync(skillDir, { recursive: true, force: true }); } catch (e) { /* перезапишем файлы поверх */ }
copyDir(SKILL_SRC, skillDir);

console.log('Каталог агента: ' + agentDir);
console.log((existed ? 'MCP-сервер обновлён: ' : 'MCP-сервер добавлен: ') + 'dia');
console.log('  запись в ' + mcpPath + ':');
console.log('  command: ' + entry.command);
console.log('  args: ' + JSON.stringify(entry.args));
console.log('  резервная копия: ' + mcpPath + '.dia.bak');
console.log('Скилл установлен: ' + path.join(skillDir, 'SKILL.md'));
console.log('Готово. В новой сессии доступны инструменты mcp__dia__* и команда /skill:dia.');
