#!/usr/bin/env node
// Atualiza EXPO_PUBLIC_API_URL no .env com o IPv4 atual do notebook antes de
// subir o Expo (o IP do Wi-Fi muda com o DHCP e o celular passa a dar
// "Network Error"). Roda sozinho no `npm start` / `npm run android` / `ios`.
//
// - Só troca URLs de rede local (http://<IP privado ou localhost>:<porta>).
//   Uma URL de túnel (https://...trycloudflare.com etc.) é mantida.
// - Mantém a porta já configurada (padrão 3000) e as demais linhas do .env.
// - Pular: SYNC_IP=0 npm start
const fs = require("fs");
const os = require("os");
const path = require("path");

const ENV_PATH = path.join(__dirname, "..", ".env");
const KEY = "EXPO_PUBLIC_API_URL";
const DEFAULT_PORT = "3000";

const VIRTUAL_RE = /vethernet|virtualbox|vmware|hyper-v|wsl|docker|loopback|bluetooth|tailscale|zerotier|vpn|tap|tun/i;
const PREFERRED_RE = /wi-?fi|wlan|wireless|ethernet|^en\d|^eth\d|^wl/i;

const isPrivateIPv4 = (ip) =>
  /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);

// Escolhe o IPv4 da placa física (Wi-Fi/Ethernet) em rede privada.
function detectLanIPv4(interfaces = os.networkInterfaces()) {
  const candidatos = [];
  for (const [nome, lista] of Object.entries(interfaces)) {
    for (const iface of lista || []) {
      const ipv4 = iface.family === "IPv4" || iface.family === 4;
      if (!ipv4 || iface.internal || !isPrivateIPv4(iface.address)) continue;
      if (iface.address.startsWith("169.254.")) continue;
      const pontos = (VIRTUAL_RE.test(nome) ? 0 : 2) + (PREFERRED_RE.test(nome) ? 1 : 0)
        + (iface.address.startsWith("192.168.") ? 0.5 : 0);
      candidatos.push({ nome, ip: iface.address, pontos });
    }
  }
  candidatos.sort((a, b) => b.pontos - a.pontos);
  return candidatos[0] || null;
}

// URL de rede local que pode ser substituída pelo IP atual.
function isLocalHttpUrl(url) {
  const m = /^http:\/\/([^/:]+)(?::\d+)?\/?$/i.exec(String(url || "").trim());
  if (!m) return false;
  const host = m[1].toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "10.0.2.2" || isPrivateIPv4(host);
}

// Devolve { content, from, to, changed } com o .env atualizado.
function updateEnvContent(content, ip) {
  const linhas = String(content || "").split(/\r?\n/);
  const re = new RegExp(`^\\s*${KEY}\\s*=\\s*(.*)$`);
  const idx = linhas.findIndex((l) => re.test(l));
  const atual = idx >= 0 ? linhas[idx].match(re)[1].trim().replace(/^["']|["']$/g, "") : "";

  if (atual && !isLocalHttpUrl(atual)) {
    return { content, from: atual, to: atual, changed: false, kept: true };
  }
  const porta = (/:(\d+)\/?$/.exec(atual) || [])[1] || DEFAULT_PORT;
  const nova = `http://${ip}:${porta}`;
  if (atual === nova) return { content, from: atual, to: nova, changed: false };

  if (idx >= 0) linhas[idx] = `${KEY}=${nova}`;
  else {
    if (linhas.length && linhas[linhas.length - 1] === "") linhas.pop();
    linhas.push(`${KEY}=${nova}`, "");
  }
  const eol = /\r\n/.test(content || "") ? "\r\n" : "\n";
  return { content: linhas.join(eol), from: atual, to: nova, changed: true };
}

function main() {
  if (process.env.SYNC_IP === "0") return;
  const lan = detectLanIPv4();
  if (!lan) {
    console.warn("[sync-ip] Nenhum IPv4 de rede local encontrado; .env mantido.");
    return;
  }
  const antes = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, "utf8") : "";
  const r = updateEnvContent(antes, lan.ip);
  if (r.kept) {
    console.log(`[sync-ip] ${KEY} é um túnel/URL pública (${r.from}); mantido.`);
  } else if (r.changed) {
    fs.writeFileSync(ENV_PATH, r.content);
    console.log(`[sync-ip] ${KEY}: ${r.from || "(vazio)"} → ${r.to}  (${lan.nome})`);
  } else {
    console.log(`[sync-ip] ${KEY} já está em ${r.to}  (${lan.nome})`);
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    // Nunca impede o Expo de subir.
    console.warn("[sync-ip] Falhou, .env mantido:", error.message);
  }
}

module.exports = { detectLanIPv4, updateEnvContent, isLocalHttpUrl, isPrivateIPv4 };
