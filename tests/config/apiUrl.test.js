// URL única da API + script que sincroniza o IPv4 do notebook no .env.
import {
  getApiUrl,
  getServerUnreachableMessage,
  normalizeApiUrl,
} from '../../src/config/apiUrl';

const {
  detectLanIPv4,
  isLocalHttpUrl,
  updateEnvContent,
} = require('../../scripts/sync-ip');

describe('normalizeApiUrl / getApiUrl', () => {
  const ORIGINAL = process.env.EXPO_PUBLIC_API_URL;
  afterEach(() => { process.env.EXPO_PUBLIC_API_URL = ORIGINAL; });

  it('remove barras finais e /api duplicado', () => {
    expect(normalizeApiUrl('http://192.168.1.7:3000/')).toBe('http://192.168.1.7:3000');
    expect(normalizeApiUrl('http://192.168.1.7:3000//')).toBe('http://192.168.1.7:3000');
    expect(normalizeApiUrl(' https://x.trycloudflare.com/api/ ')).toBe('https://x.trycloudflare.com');
    expect(normalizeApiUrl(undefined)).toBe('');
  });

  it('lê só EXPO_PUBLIC_API_URL, a cada chamada', () => {
    process.env.EXPO_PUBLIC_API_URL = 'http://10.0.0.5:3000/';
    expect(getApiUrl()).toBe('http://10.0.0.5:3000');
    delete process.env.EXPO_PUBLIC_API_URL;
    expect(getApiUrl()).toBe('');
  });

  it('mensagem de servidor inalcançável cita a URL (ou a falta dela)', () => {
    expect(getServerUnreachableMessage('http://192.168.1.7:3000')).toContain('(http://192.168.1.7:3000)');
    expect(getServerUnreachableMessage('')).toContain('EXPO_PUBLIC_API_URL não configurada');
  });
});

describe('scripts/sync-ip', () => {
  it('prefere o Wi-Fi físico a adaptadores virtuais (WSL/Hyper-V)', () => {
    const lan = detectLanIPv4({
      'vEthernet (WSL)': [{ family: 'IPv4', address: '172.20.48.1', internal: false }],
      'Loopback Pseudo-Interface 1': [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
      'Wi-Fi': [
        { family: 'IPv6', address: 'fe80::1', internal: false },
        { family: 'IPv4', address: '192.168.1.7', internal: false },
      ],
    });
    expect(lan).toEqual(expect.objectContaining({ nome: 'Wi-Fi', ip: '192.168.1.7' }));
  });

  it('sem rede local devolve null', () => {
    expect(detectLanIPv4({ lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true }] })).toBeNull();
  });

  it('troca o IP antigo mantendo a porta, os comentários e o CRLF', () => {
    const antes = '# comentário\r\nEXPO_PUBLIC_API_URL=http://192.168.1.5:3000\r\nOUTRA=1\r\n';
    const r = updateEnvContent(antes, '192.168.1.7');
    expect(r.changed).toBe(true);
    expect(r.content).toBe('# comentário\r\nEXPO_PUBLIC_API_URL=http://192.168.1.7:3000\r\nOUTRA=1\r\n');
  });

  it('mantém porta customizada e não reescreve se já está certo', () => {
    expect(updateEnvContent('EXPO_PUBLIC_API_URL=http://10.0.0.2:4000\n', '192.168.1.7').content)
      .toBe('EXPO_PUBLIC_API_URL=http://192.168.1.7:4000\n');
    expect(updateEnvContent('EXPO_PUBLIC_API_URL=http://192.168.1.7:3000\n', '192.168.1.7').changed).toBe(false);
  });

  it('cria a linha quando o .env não tem a variável', () => {
    expect(updateEnvContent('', '192.168.1.7').content).toBe('EXPO_PUBLIC_API_URL=http://192.168.1.7:3000\n');
  });

  it('não mexe em URL de túnel/pública', () => {
    const antes = 'EXPO_PUBLIC_API_URL=https://abc.trycloudflare.com\n';
    const r = updateEnvContent(antes, '192.168.1.7');
    expect(r.changed).toBe(false);
    expect(r.kept).toBe(true);
    expect(r.content).toBe(antes);
    expect(isLocalHttpUrl('http://localhost:3000')).toBe(true);
    expect(isLocalHttpUrl('http://api.openest.com')).toBe(false);
  });
});
