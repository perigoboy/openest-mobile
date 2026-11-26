// tests/screens/Login.test.js
import React from 'react';
import { Alert } from 'react-native';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import Login from '../../src/screens/Login';

const mockSignIn = jest.fn();

jest.mock('../../src/contexts/AuthContext', () => ({
  useAuth: () => ({
    signIn: mockSignIn,
  }),
}));

function renderLogin() {
  const navigation = { navigate: jest.fn(), goBack: jest.fn() };
  render(<Login navigation={navigation} />);
  return { navigation };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSignIn.mockResolvedValue(undefined);
});

describe('Login — validação de campos', () => {
  it('exibe alerta quando e-mail e senha estão vazios', () => {
    renderLogin();
    fireEvent.press(screen.getByTestId('btn-submit'));
    expect(Alert.alert).toHaveBeenCalledWith(
      'Atenção',
      'Por favor, preencha todos os campos.'
    );
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it('exibe alerta quando apenas o e-mail está preenchido', () => {
    renderLogin();
    fireEvent.changeText(screen.getByTestId('input-email'), 'a@b.com');
    fireEvent.press(screen.getByTestId('btn-submit'));
    expect(Alert.alert).toHaveBeenCalledWith(
      'Atenção',
      'Por favor, preencha todos os campos.'
    );
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it('exibe alerta quando apenas a senha está preenchida', () => {
    renderLogin();
    fireEvent.changeText(screen.getByTestId('input-password'), 'senha123');
    fireEvent.press(screen.getByTestId('btn-submit'));
    expect(Alert.alert).toHaveBeenCalledWith(
      'Atenção',
      'Por favor, preencha todos os campos.'
    );
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it('não considera válido quando só há espaços em branco', () => {
    renderLogin();
    fireEvent.changeText(screen.getByTestId('input-email'), '   ');
    fireEvent.changeText(screen.getByTestId('input-password'), '   ');
    fireEvent.press(screen.getByTestId('btn-submit'));
    expect(Alert.alert).toHaveBeenCalledWith(
      'Atenção',
      'Por favor, preencha todos os campos.'
    );
    expect(mockSignIn).not.toHaveBeenCalled();
  });
});

describe('Login — submit com dados válidos', () => {
  it('chama signIn com e-mail e senha corretos', async () => {
    renderLogin();
    fireEvent.changeText(screen.getByTestId('input-email'), 'ana@test.com');
    fireEvent.changeText(screen.getByTestId('input-password'), 'senha123');
    fireEvent.press(screen.getByTestId('btn-submit'));
    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith('ana@test.com', 'senha123');
    });
  });
});

describe('Login — tratamento de erro', () => {
  it('exibe alerta de erro quando signIn lança exceção', async () => {
    mockSignIn.mockRejectedValueOnce(new Error('401'));
    renderLogin();
    fireEvent.changeText(screen.getByTestId('input-email'), 'ana@test.com');
    fireEvent.changeText(screen.getByTestId('input-password'), 'errada');
    fireEvent.press(screen.getByTestId('btn-submit'));
    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Erro no login',
        'Verifique suas credenciais e tente novamente.'
      );
    });
  });
});

describe('Login — servidor inalcançável', () => {
  const ORIGINAL = process.env.EXPO_PUBLIC_API_URL;
  afterEach(() => { process.env.EXPO_PUBLIC_API_URL = ORIGINAL; });

  it('Network Error mostra o Alert com a URL da API e o que verificar', async () => {
    process.env.EXPO_PUBLIC_API_URL = 'http://192.168.1.7:3000/';
    const networkError = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK', request: {} });
    mockSignIn.mockRejectedValueOnce(networkError);
    renderLogin();
    fireEvent.changeText(screen.getByTestId('input-email'), 'ana@test.com');
    fireEvent.changeText(screen.getByTestId('input-password'), '123456');
    fireEvent.press(screen.getByTestId('btn-submit'));
    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Sem conexão com o servidor',
        'Não foi possível conectar ao servidor (http://192.168.1.7:3000). Verifique se o backend está rodando na porta 3000 e se o celular está no mesmo Wi-Fi.'
      );
    });
    expect(Alert.alert).not.toHaveBeenCalledWith('Erro no login', expect.anything());
  });

  it('senha errada (401) continua com a mensagem de credenciais', async () => {
    mockSignIn.mockRejectedValueOnce({ response: { status: 401 } });
    renderLogin();
    fireEvent.changeText(screen.getByTestId('input-email'), 'ana@test.com');
    fireEvent.changeText(screen.getByTestId('input-password'), 'errada');
    fireEvent.press(screen.getByTestId('btn-submit'));
    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith('Erro no login', 'Verifique suas credenciais e tente novamente.');
    });
  });
});

describe('Login — navegação', () => {
  it('navega para ForgotPassword ao clicar no link', () => {
    const { navigation } = renderLogin();
    fireEvent.press(screen.getByTestId('link-forgot'));
    expect(navigation.navigate).toHaveBeenCalledWith('ForgotPassword');
  });

  it('navega para Register ao clicar no link de cadastro', () => {
    const { navigation } = renderLogin();
    fireEvent.press(screen.getByTestId('link-register'));
    expect(navigation.navigate).toHaveBeenCalledWith('Register');
  });
});
describe('Login — respostas do servidor', () => {
  function enviar() {
    renderLogin();
    fireEvent.changeText(screen.getByTestId('input-email'), 'ana@test.com');
    fireEvent.changeText(screen.getByTestId('input-password'), 'senha123');
    fireEvent.press(screen.getByTestId('btn-submit'));
  }

  it('excesso de tentativas (429) mostra o aviso da API, não "credenciais"', async () => {
    mockSignIn.mockRejectedValueOnce({ response: { status: 429, data: { message: 'Muitas tentativas de login. Aguarde 15 minutos e tente de novo.' } } });
    enviar();
    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith('Muitas tentativas', 'Muitas tentativas de login. Aguarde 15 minutos e tente de novo.');
    });
  });

  it('conta banida (403) mostra o motivo do bloqueio', async () => {
    mockSignIn.mockRejectedValueOnce({ response: { status: 403, data: { message: 'Acesso negado. Sua conta foi banida por violação das nossas diretrizes.' } } });
    enviar();
    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith('Acesso negado', 'Acesso negado. Sua conta foi banida por violação das nossas diretrizes.');
    });
  });

  it('senha errada (401) continua com a mensagem de credenciais', async () => {
    mockSignIn.mockRejectedValueOnce({ response: { status: 401, data: { message: 'E-mail ou senha incorretos.' } } });
    enviar();
    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith('Erro no login', 'Verifique suas credenciais e tente novamente.');
    });
  });
});
