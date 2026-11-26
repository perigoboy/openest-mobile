import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import {
  classifyNetworkError,
  enqueueFailedRequest,
  hasNetworkErrorHandler,
} from './networkErrors';
import { getApiUrl } from '../config/apiUrl';
import { tratarNaoAutorizado } from './session';

// 10 s: sem resposta, desiste em vez de travar o login indefinidamente.
export const API_TIMEOUT_MS = 10000;

const api = axios.create({
  baseURL: getApiUrl() || undefined,
  timeout: API_TIMEOUT_MS,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Interceptor de requisição para injetar o Token JWT automaticamente
api.interceptors.request.use(
  async (config) => {
    // URL normalizada (sem barra final) vinda só de EXPO_PUBLIC_API_URL.
    config.baseURL = getApiUrl() || config.baseURL;
    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (error) {
      console.error('Erro ao recuperar o token do SecureStore', error);
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// T050 — Interceptor global de falhas de rede/timeout.
// Marca o erro (error.networkErrorKind) e, se o <NetworkErrorBanner /> estiver
// montado, segura a requisição até o usuário tocar em "Tentar novamente"
// (refaz a chamada) ou fechar o aviso (rejeita com o erro original).
// Requisições de segundo plano podem pular o banner com
// `{ skipGlobalErrorHandler: true }` no config do axios.
export function handleResponseError(error) {
  // Token vencido/inválido ou conta banida: encerra a sessão (ver session.js).
  tratarNaoAutorizado(error);
  const kind = classifyNetworkError(error);
  if (kind && error && typeof error === 'object') {
    error.networkErrorKind = kind;
  }

  const config = error?.config;
  if (!kind || !config || config.skipGlobalErrorHandler || !hasNetworkErrorHandler()) {
    return Promise.reject(error);
  }

  return enqueueFailedRequest({
    kind,
    error,
    retry: () => api.request(config),
  });
}

api.interceptors.response.use((response) => response, handleResponseError);

export default api;
