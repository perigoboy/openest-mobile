import React, { createContext, useState, useEffect, useContext, useRef } from 'react';
import { Alert } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import api from '../services/api';
import { definirAoExpirarSessao, liberarSessao } from '../services/session';
import { unregisterPushNotificationsAsync } from '../services/notifications';
import { classifyNetworkError } from '../services/networkErrors';
import { getApiUrl } from '../config/apiUrl';
import { getUserAvatar } from '../utils/avatar';

// Campos de foto sempre coerentes: `avatar` é recalculado das fotos (a 1ª da
// galeria ou o foto_url), para nunca ficar com uma foto antiga.
function comAvatar(usuario) {
  if (!usuario || typeof usuario !== 'object') return usuario;
  return { ...usuario, avatar: getUserAvatar({ photos: usuario.photos, foto_url: usuario.foto_url }) };
}

const AuthContext = createContext({});

// Servidor fora do alcance (IP errado, backend parado, outro Wi-Fi) não é bug
// do app: vira um aviso discreto em dev, em vez do LogBox vermelho do
// console.error. A tela mostra o Alert explicando o que verificar.
function logAuthError(contexto, error) {
  if (classifyNetworkError(error)) {
    if (__DEV__) console.warn(`${contexto}: servidor inalcançável em ${getApiUrl() || '(sem EXPO_PUBLIC_API_URL)'} — ${error?.message}`);
    return;
  }
  console.error(`${contexto}:`, error);
}

// Mock de desenvolvimento (FRONT-ONLY, sem backend).
// Permite acessar todas as telas pelo fluxo normal de Login com:
// usuário: "admin" (ou "admin@openest.local") + senha: "123".
// Nenhuma rota foi removida/alterada — só um atalho antes da chamada real à API.
const MOCK_CREDENTIALS = {
  username: 'admin',
  email: 'admin@openest.local',
  password: '123',
};

const MOCK_USER = {
  id: 'mock-admin-id',
  name: 'Admin (mock)',
  username: 'admin',
  email: 'admin@openest.local',
  foto_url: '',
  verificado: true,
};

const MOCK_TOKEN = 'mock-token-admin-123';

function isMockCredentials(email, password) {
  const normalizedEmail = String(email || '')
    .trim()
    .toLowerCase();
  const normalizedPassword = String(password || '').trim();
  return (
    normalizedPassword === MOCK_CREDENTIALS.password &&
    (normalizedEmail === MOCK_CREDENTIALS.username ||
      normalizedEmail === MOCK_CREDENTIALS.email)
  );
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Verifica se já existe um token salvo ao iniciar o app
  useEffect(() => {
    async function loadStorageData() {
      try {
        const storedToken = await SecureStore.getItemAsync('user_token');
        const storedUser = await SecureStore.getItemAsync('user_data');

        if (storedToken && storedUser) {
          setUser(comAvatar(JSON.parse(storedUser)));
        }
      } catch (error) {
        console.error('Erro ao carregar dados de autenticação', error);
      } finally {
        setLoading(false);
      }
    }

    loadStorageData();
  }, []);

  // Função de Login
  async function signIn(email, password) {
    // Atalho FRONT-ONLY: admin/123 entra sem backend para liberar as telas.
    if (isMockCredentials(email, password)) {
      await SecureStore.setItemAsync('user_token', MOCK_TOKEN);
      await SecureStore.setItemAsync('user_data', JSON.stringify(MOCK_USER));
      setUser(MOCK_USER);
      return;
    }

    try {
      // T011: rota real do backend é POST /api/users/login (ver server.js:
      // app.use("/api/users", userRoutes) + userRoutes.js: router.post('/login', ...))
      const response = await api.post('/api/users/login', { email, password });

      const { token, user: userData } = response.data;

      // Salva de forma segura no SecureStore
      const sessao = comAvatar(userData);
      await SecureStore.setItemAsync('user_token', token);
      await SecureStore.setItemAsync('user_data', JSON.stringify(sessao));

      liberarSessao(); // sessão nova: um 401 futuro volta a ser tratado
      setUser(sessao);
    } catch (error) {
      logAuthError('Erro no login', error);
      throw error;
    }
  }

  // Função de Cadastro (T012)
  async function signUp(name, email, password, statusRelacionamento) {
    try {
      // Rota real: POST /api/users/register (server.js: app.use("/api/users", userRoutes)).
      // O backend hoje só lê name/email/password (ver userController.js) — status_relacionamento
      // é enviado para já deixar o cliente pronto, mas ainda não é persistido pela API.
      const response = await api.post('/api/users/register', {
        name,
        email,
        password,
        status_relacionamento: statusRelacionamento,
      });

      const { token, user: userData } = response.data;

      // Auto-login: reaproveita o mesmo mecanismo do signIn, sem precisar
      // de uma segunda chamada de rede para /login.
      await SecureStore.setItemAsync('user_token', token);
      await SecureStore.setItemAsync('user_data', JSON.stringify(userData));

      liberarSessao();
      setUser(userData);
    } catch (error) {
      logAuthError('Erro no cadastro', error);
      throw error;
    }
  }

  // Atualiza o usuário logado em memória + SecureStore (foto, nome, etc.).
  // Usado pela tela de Perfil ao salvar/enviar foto, para o avatar do topo da
  // Descoberta e o do Perfil refletirem a mudança na hora.
  // Updater PURO: a gravação no SecureStore fica no efeito logo abaixo.
  async function updateUser(partial) {
    if (!partial || typeof partial !== "object") return;
    setUser((current) => comAvatar({ ...(current || {}), ...partial }));
  }

  // Sessão alterada (updateUser, login...) → salva no SecureStore. Antes a
  // gravação ficava DENTRO do updater do setUser, que o React roda durante a
  // renderização (e duas vezes no StrictMode). Sem usuário (logout ou sessão
  // expirada) não grava nada.
  useEffect(() => {
    if (loading || !user) return;
    // Salvar é só conveniência: nenhum erro do armazenamento (síncrono ou não)
    // pode derrubar o AuthProvider — e com ele o app inteiro.
    Promise.resolve()
      .then(() => SecureStore.setItemAsync("user_data", JSON.stringify(user)))
      .catch((error) => console.error("Erro ao salvar dados do usuário:", error));
  }, [user, loading]);

  // Foto do usuário logado: o login devolvia só { id, name, email } e a sessão
  // ficava sem foto_url/photos (o "É um Match!" caía nas iniciais). Ao abrir
  // a sessão (login, cadastro ou app reaberto) busca o perfil e completa.
  const perfilSincronizado = useRef(null);
  useEffect(() => {
    if (!user?.id || perfilSincronizado.current === user.id) return undefined;
    let cancelado = false;
    (async () => {
      const token = await SecureStore.getItemAsync('user_token').catch(() => null);
      if (cancelado || !token || String(token).startsWith('mock-')) return;
      perfilSincronizado.current = user.id;
      try {
        const { data } = await api.get('/api/users/perfil', { skipGlobalErrorHandler: true });
        if (cancelado || !data) return;
        const photos = Array.isArray(data.photos) ? data.photos.filter(Boolean) : [];
        updateUser({ ...(data.name ? { name: data.name } : {}), foto_url: data.foto_url || photos[0] || null, photos });
      } catch (error) {
        perfilSincronizado.current = null; // tenta de novo na próxima abertura
      }
    })();
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Token vencido, inválido ou conta banida (401 em qualquer chamada): encerra
  // a sessão e volta para o Login com o aviso. Sem a chamada de "remover push"
  // do signOut: ela é autenticada e daria 401 de novo com o token vencido.
  useEffect(() => {
    definirAoExpirarSessao(async (motivo) => {
      perfilSincronizado.current = null;
      await SecureStore.deleteItemAsync('user_token').catch(() => {});
      await SecureStore.deleteItemAsync('user_data').catch(() => {});
      setUser(null);
      if (motivo === 'banida') {
        Alert.alert('Conta banida', 'Sua conta foi banida por violação das nossas diretrizes.');
      } else {
        Alert.alert('Sessão expirada', 'Entre de novo para continuar.');
      }
    });
    return () => definirAoExpirarSessao(null);
  }, []);

  // Função de Logout
  async function signOut() {
    try {
      // T048 — este aparelho para de receber push da conta. Precisa vir ANTES
      // de apagar o token, pois a rota é autenticada. Nunca lança.
      await unregisterPushNotificationsAsync();
      await SecureStore.deleteItemAsync('user_token');
      await SecureStore.deleteItemAsync('user_data');
      setUser(null);
    } catch (error) {
      console.error('Erro ao sair da conta', error);
    }
  }

  return (
    <AuthContext.Provider value={{ signed: !!user, user, loading, signIn, signUp, signOut, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve ser usado dentro de um AuthProvider');
  }
  return context;
}