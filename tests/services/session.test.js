// tests/services/session.test.js
// Sessão que caiu no servidor (401): token vencido/inválido ou conta banida.
// Antes não havia tratamento global — cada tela mostrava erro solto e a
// pessoa continuava "logada" com um token que não valia mais.
import { AxiosHeaders } from 'axios';
import {
  definirAoExpirarSessao,
  liberarSessao,
  tratarNaoAutorizado,
  __resetSessionForTests,
} from '../../src/services/session';
import { handleResponseError } from '../../src/services/api';

const erro401 = ({ url = '/api/conversas', token = 'jwt-real', data = { error: 'Token inválido ou expirado' }, headers } = {}) => ({
  response: { status: 401, data },
  config: { url, headers: headers || (token ? { Authorization: `Bearer ${token}` } : {}) },
});
const flush = () => new Promise((r) => setImmediate(r));

let handler;
beforeEach(() => {
  __resetSessionForTests();
  handler = jest.fn();
  definirAoExpirarSessao(handler);
});

it('401 de uma chamada autenticada encerra a sessão (motivo "expirada")', async () => {
  expect(tratarNaoAutorizado(erro401())).toBe(true);
  await flush();
  expect(handler).toHaveBeenCalledTimes(1);
  expect(handler).toHaveBeenCalledWith('expirada');
});

it('conta banida (code account_banned) → motivo "banida"', async () => {
  tratarNaoAutorizado(erro401({ data: { error: 'Conta banida', code: 'account_banned' } }));
  await flush();
  expect(handler).toHaveBeenCalledWith('banida');
});

it('vários 401 juntos avisam UMA vez; depois de um login novo volta a valer', async () => {
  tratarNaoAutorizado(erro401());
  tratarNaoAutorizado(erro401({ url: '/api/interactions/received' }));
  tratarNaoAutorizado(erro401({ url: '/api/users/perfil' }));
  await flush();
  expect(handler).toHaveBeenCalledTimes(1);

  liberarSessao();
  tratarNaoAutorizado(erro401());
  await flush();
  expect(handler).toHaveBeenCalledTimes(2);
});

it('senha errada no login/cadastro, pedido sem token e login de demonstração NÃO derrubam a sessão', async () => {
  expect(tratarNaoAutorizado(erro401({ url: '/api/users/login' }))).toBe(false);
  expect(tratarNaoAutorizado(erro401({ url: '/api/users/register' }))).toBe(false);
  expect(tratarNaoAutorizado(erro401({ token: null }))).toBe(false);
  expect(tratarNaoAutorizado(erro401({ token: 'mock-token-admin-123' }))).toBe(false);
  expect(tratarNaoAutorizado({ response: { status: 403, data: {} }, config: { url: '/api/x', headers: { Authorization: 'Bearer t' } } })).toBe(false);
  expect(tratarNaoAutorizado({ response: { status: 500 }, config: {} })).toBe(false);
  expect(tratarNaoAutorizado(new Error('Network Error'))).toBe(false);
  await flush();
  expect(handler).not.toHaveBeenCalled();
});

it('lê o token também em AxiosHeaders (formato real do axios 1.x)', async () => {
  const headers = new AxiosHeaders();
  headers.set('Authorization', 'Bearer jwt-real');
  expect(tratarNaoAutorizado(erro401({ headers }))).toBe(true);
  await flush();
  expect(handler).toHaveBeenCalledTimes(1);
});

it('o interceptor do api.js aciona o tratamento e continua rejeitando o erro', async () => {
  const error = erro401();
  await expect(handleResponseError(error)).rejects.toBe(error);
  await flush();
  expect(handler).toHaveBeenCalledWith('expirada');
});
