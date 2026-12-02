// Sessão que caiu no servidor: token vencido/inválido ou conta banida.
//
// Antes não havia tratamento global de 401: com o token vencido cada tela
// mostrava erro solto (ou ficava vazia/carregando) e a pessoa continuava
// "logada". Agora o interceptor do api.js avisa aqui e o AuthContext encerra a
// sessão uma única vez (vários pedidos falhando juntos não repetem o aviso).
let aoExpirar = null;
let encerrando = false;

// O AuthContext registra o que fazer quando a sessão cai.
export function definirAoExpirarSessao(fn) {
  aoExpirar = typeof fn === "function" ? fn : null;
}

// Nova sessão (login/cadastro): libera o próximo aviso.
export function liberarSessao() {
  encerrando = false;
}

// motivo: 'expirada' | 'banida'. Devolve true se avisou.
export function avisarSessaoExpirada(motivo = "expirada") {
  if (!aoExpirar || encerrando) return false;
  encerrando = true;
  Promise.resolve()
    .then(() => aoExpirar(motivo))
    .catch((error) => console.warn("Falha ao encerrar a sessão expirada:", error?.message));
  return true;
}

const lerHeader = (headers, nome) => {
  if (!headers) return null;
  if (typeof headers.get === "function") return headers.get(nome) || headers.get(nome.toLowerCase()) || null;
  return headers[nome] || headers[nome.toLowerCase()] || null;
};

// 401 de uma chamada AUTENTICADA → sessão caiu. Ficam de fora o próprio
// login/cadastro (senha errada também é 401, mas sem token) e o login de
// demonstração (token "mock-...", sem backend).
export function tratarNaoAutorizado(error) {
  if (error?.response?.status !== 401) return false;
  const auth = String(lerHeader(error?.config?.headers, "Authorization") || "");
  if (!auth || /^Bearer\s+mock-/i.test(auth)) return false;
  const url = String(error?.config?.url || "");
  if (/\/users\/(login|register)(\?|$)/.test(url)) return false;
  return avisarSessaoExpirada(error.response.data?.code === "account_banned" ? "banida" : "expirada");
}

// Só para testes.
export function __resetSessionForTests() {
  aoExpirar = null;
  encerrando = false;
}
