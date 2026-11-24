// Única fonte da URL do backend no app (axios, Socket.IO, mídia, mensagens).
//
// Vem SÓ de EXPO_PUBLIC_API_URL (o `npm start` atualiza o .env com o IPv4
// atual do notebook — ver scripts/sync-ip.js). Lida a cada chamada, e não numa
// constante, para os testes poderem trocar o valor; no app o Expo substitui
// `process.env.EXPO_PUBLIC_API_URL` pelo valor literal no bundle.

// Sem barras no fim (evita `//api/...`) e sem `/api` duplicado.
export function normalizeApiUrl(raw) {
  return String(raw || "")
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/api$/i, "");
}

// URL da API, ou "" quando não configurada.
export function getApiUrl() {
  return normalizeApiUrl(process.env.EXPO_PUBLIC_API_URL);
}

// Texto para o usuário quando o celular não alcança o servidor.
export function getServerUnreachableMessage(url = getApiUrl()) {
  const alvo = url || "EXPO_PUBLIC_API_URL não configurada";
  return (
    `Não foi possível conectar ao servidor (${alvo}). ` +
    "Verifique se o backend está rodando na porta 3000 e se o celular está no mesmo Wi-Fi."
  );
}
