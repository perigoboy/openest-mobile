// tests/screens/Discovery.test.js
// T030 — Discovery Engine: a tela consome fetchCompatibleProfiles (mockado)
// e exibe o baralho vindo da API; os testes de filtragem continuam cobrindo a
// função pura applyPreferences (T027/T028).
import React from 'react';
import { Alert } from 'react-native';
import { render, screen, fireEvent, act, within } from '@testing-library/react-native';
import Discovery, { applyPreferences } from '../../src/screens/Discovery';
import { fetchMyProfile } from "../../src/services/profile";
import { Image } from "react-native";
import { MOCK_PROFILES } from '../../src/screens/Discovery/mockProfiles';
import { fetchCompatibleProfiles } from '../../src/services/discovery';
import { likeProfile, passProfile } from '../../src/services/interactions';
import { submitReport } from '../../src/services/moderation';
import { DiscoveryCard } from '../../src/components';

jest.mock('../../src/services/searchPreferences', () => {
  const actual = jest.requireActual('../../src/services/searchPreferences');
  return { ...actual, loadPreferences: jest.fn(async () => actual.DEFAULT_PREFERENCES) };
});

// Mock do serviço T030: o baralho passa a vir da API (aqui devolvemos o
// MOCK_PROFILES já no shape normalizado do card para os testes de fluxo).
jest.mock('../../src/services/discovery', () => {
  const actual = jest.requireActual('../../src/services/discovery');
  const { MOCK_PROFILES: profiles } = jest.requireActual('../../src/screens/Discovery/mockProfiles');
  return {
    ...actual,
    fetchCompatibleProfiles: jest.fn(async () => ({
      profiles,
      hasMore: false,
      total: profiles.length,
    })),
  };
});

// Super Match (★): cota e envio simulados.
jest.mock('../../src/services/likes', () => {
  const actual = jest.requireActual('../../src/services/likes');
  return {
    ...actual,
    fetchSuperQuota: jest.fn(async () => ({ limit: 2, used: 0, remaining: 2, nextResetAt: null })),
    superLikeUser: jest.fn(async () => ({ matched: false, isSuper: true, superQuota: { limit: 2, used: 1, remaining: 1, nextResetAt: null } })),
  };
});

jest.mock('../../src/services/moderation', () => ({
  REPORT_REASONS: [
    'Bullying ou perfil inadequado',
    'Suicídio, automutilação ou distúrbios alimentares',
    'Violência, ódio ou exploração',
    'Venda ou promoção de itens proibidos',
    'Nudez ou atividade sexual',
    'Golpe, fraude ou spam',
    'Informação falsa',
  ],
  submitReport: jest.fn(),
}));

jest.mock('../../src/services/profile', () => ({
  fetchMyProfile: jest.fn().mockResolvedValue({}),
}));

jest.mock('../../src/services/interactions', () => ({
  ...jest.requireActual('../../src/services/interactions'),
  likeProfile: jest.fn(),
  // A tela usa a versão com a conversa do match; aqui ela segue o likeProfile.
  likeProfileWithMatch: jest.fn(async (id) => {
    const match = await require('../../src/services/interactions').likeProfile(id);
    return { match, conversationId: match ? 77 : null };
  }),
  passProfile: jest.fn().mockResolvedValue({}),
}));

// Os botões ♥ / X animam o cartão para fora antes de trocar de perfil:
// espera a saída (SWIPE_EXIT_DURATION_MS) terminar.
const finishSwipe = () => act(() => new Promise((resolve) => setTimeout(resolve, 400)));

jest.mock('../../src/components', () => {
  const ReactActual = require('react');
  const actual = jest.requireActual('../../src/components');
  return {
    ...actual,
    // Envolve o card real registrando as props: permite testar o onSwipe do
    // gesto de swipe (T032) mantendo a renderização verdadeira nos demais
    // testes deste arquivo.
    DiscoveryCard: jest.fn((props) => ReactActual.createElement(actual.DiscoveryCard, props)),
  };
});

// Props do cartão do topo no render mais recente (a pilha monta até 3).
function topCardProps() {
  const tops = DiscoveryCard.mock.calls.map((c) => c[0]).filter((p) => !p.depth);
  return tops[tops.length - 1];
}

async function renderDiscovery() {
  const navigation = { navigate: jest.fn(), goBack: jest.fn() };
  render(<Discovery navigation={navigation} />);
  // Aguarda a resolução do fetch da API (T030) antes das asserções do baralho.
  await screen.findByTestId('discovery-card');
  return { navigation };
}

beforeEach(() => {
  jest.clearAllMocks();
  likeProfile.mockResolvedValue(false);
});

describe('Discovery — redesign liquid glass', () => {
  beforeEach(() => {
    submitReport.mockReset();
  });

  it('busca os perfis compatíveis na API na montagem (T030)', async () => {
    await renderDiscovery();
    expect(fetchCompatibleProfiles).toHaveBeenCalledTimes(1);
  });

  it('mostra a logo central e o botão de filtros', async () => {
    await renderDiscovery();
    expect(screen.getByTestId('discovery-brand')).toBeTruthy();
    expect(screen.getByTestId('btn-filters')).toBeTruthy();
  });

  it('abre a tela de filtros pelo botão do topo', async () => {
    const { navigation } = await renderDiscovery();
    fireEvent.press(screen.getByTestId('btn-filters'));
    expect(navigation.navigate).toHaveBeenCalledWith(
      'SearchPreferences',
      expect.objectContaining({ initial: expect.any(Object) })
    );
  });

  it('navega para Configurações ao tocar na foto do próprio usuário', async () => {
    const { navigation } = await renderDiscovery();
    fireEvent.press(screen.getByTestId('btn-my-avatar'));
    expect(navigation.navigate).toHaveBeenCalledWith('Settings');
  });

  it('mostra o primeiro perfil devolvido pela API', async () => {
    await renderDiscovery();
    expect(screen.getByTestId('discovery-card')).toBeTruthy();
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain('Julio e Talita');
  });

  it('filtra o baralho por distância, idade e grupo (T027)', () => {
    expect(applyPreferences(MOCK_PROFILES, { minAge: 18, maxAge: 35, maxDistanceKm: 1, gender: 'all' }).map((p) => p.name))
      .toEqual(['Juliana Ferraz']);
    expect(applyPreferences(MOCK_PROFILES, { minAge: 26, maxAge: 26, maxDistanceKm: 500, gender: 'all' }).map((p) => p.name))
      .toEqual(['Juliana Ferraz', 'Julia Maria', 'Sofia Espanha']);
    expect(applyPreferences(MOCK_PROFILES, { minAge: 18, maxAge: 35, maxDistanceKm: 500, gender: 'groups' }).map((p) => p.name))
      .toEqual(['Julia Maria', 'Sofia Espanha']);
    expect(applyPreferences(MOCK_PROFILES, { minAge: 40, maxAge: 50, maxDistanceKm: 500, gender: 'all' })).toEqual([]);
  });

  it('avança o baralho na hora, registra o like e, ao recomeçar, nunca repete quem já foi curtido/passado', async () => {
    await renderDiscovery();
    await act(async () => {
      fireEvent.press(screen.getByTestId('btn-like'));
    });
    await finishSwipe();
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain('Juliana Ferraz');
    expect(likeProfile).toHaveBeenCalledWith(MOCK_PROFILES[0].id);

    fireEvent.press(screen.getByTestId('btn-pass'));
    await finishSwipe();
    // Passar fica registrado na API (como no web).
    expect(passProfile).toHaveBeenCalledWith(MOCK_PROFILES[1].id);
    // ★ agora é um Super Match de verdade (antes só pulava o perfil).
    await act(async () => {
      fireEvent.press(screen.getByTestId('btn-superlike'));
    });
    await finishSwipe();
    const { superLikeUser } = require('../../src/services/likes');
    expect(superLikeUser).toHaveBeenCalledWith(MOCK_PROFILES[2].id);
    await act(async () => {
      fireEvent.press(screen.getByTestId('btn-like'));
    });
    await finishSwipe();
    expect(screen.getByTestId('btn-restart')).toBeTruthy();

    // "Ver de novo" recarrega da API e filtra o que já foi processado
    // (curtido, passado ou ★): nenhum deles volta (antes reaparecia o perfil
    // já curtido e a nova curtida dava 400 "Você já curtiu este perfil.").
    const chamadas = fetchCompatibleProfiles.mock.calls.length;
    await act(async () => {
      fireEvent.press(screen.getByTestId('btn-restart'));
    });
    expect(fetchCompatibleProfiles.mock.calls.length).toBe(chamadas + 1);
    expect(screen.queryByTestId('discovery-name')).toBeNull();
    expect(screen.queryByTestId('discovery-actions')).toBeNull();
    expect(likeProfile).toHaveBeenCalledTimes(2);
  });

  it('abre o modal com as duas fotos quando a API confirma o match', async () => {
    likeProfile.mockResolvedValueOnce(true);
    const { navigation } = await renderDiscovery();

    await act(async () => {
      fireEvent.press(screen.getByTestId('btn-like'));
    });
    await finishSwipe();

    expect(screen.getByText("É um Match!")).toBeTruthy();
    // As duas fotos lado a lado (a minha e a de quem deu match).
    expect(screen.getByTestId('match-celebration-me')).toBeTruthy();
    expect(screen.getByTestId('match-celebration-other')).toBeTruthy();

    fireEvent.press(screen.getByTestId('match-open-chat'));
    // Abre direto a conversa criada pelo match.
    expect(navigation.navigate).toHaveBeenCalledWith(
      'Chat',
      { conversationId: 77, contact: expect.objectContaining({ id: MOCK_PROFILES[0].id, name: 'Julio e Talita' }) }
    );
    expect(screen.queryByText("É um Match!")).toBeNull();
  });

  it('informa falha ao curtir e avança sem exibir falso match', async () => {
    likeProfile.mockRejectedValueOnce(new Error('Network unavailable'));
    await renderDiscovery();

    await act(async () => {
      fireEvent.press(screen.getByTestId('btn-like'));
    });
    await finishSwipe();

    expect(Alert.alert).toHaveBeenCalledWith(
      'Não foi possível curtir',
      'Tente novamente em instantes.'
    );
    expect(screen.queryByText("É um Match!")).toBeNull();
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain('Juliana Ferraz');
  });

  it('400 "Você já curtiu este perfil." não abre erro: trata como processado e segue', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    likeProfile.mockRejectedValueOnce({
      response: { status: 400, data: { message: 'Você já curtiu este perfil.' } },
    });
    await renderDiscovery();

    await act(async () => {
      fireEvent.press(screen.getByTestId('btn-like'));
    });
    await finishSwipe();

    expect(Alert.alert).not.toHaveBeenCalledWith('Não foi possível curtir', expect.anything());
    expect(consoleError).not.toHaveBeenCalledWith('Erro ao registrar curtida:', expect.anything(), expect.anything());
    expect(screen.queryByText("É um Match!")).toBeNull();
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain('Juliana Ferraz');
    consoleError.mockRestore();
  });

  it('toques repetidos em ♥ durante a saída registram uma única curtida', async () => {
    await renderDiscovery();

    await act(async () => {
      fireEvent.press(screen.getByTestId('btn-like'));
      fireEvent.press(screen.getByTestId('btn-like'));
      fireEvent.press(screen.getByTestId('btn-pass'));
    });
    await finishSwipe();

    expect(likeProfile).toHaveBeenCalledTimes(1);
    expect(passProfile).not.toHaveBeenCalled();
    // Avançou exatamente um cartão.
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain('Juliana Ferraz');
  });

  it('o mesmo cartão avisando o swipe duas vezes só conta uma', async () => {
    DiscoveryCard.mockClear();
    await renderDiscovery();
    const props = topCardProps();

    await act(async () => {
      props.onSwipe('like');
      props.onSwipe('like');
    });

    expect(likeProfile).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain('Juliana Ferraz');
  });

  it('não trava esperando a API: o próximo cartão aparece com a curtida ainda pendente', async () => {
    likeProfile.mockImplementationOnce(() => new Promise(() => {}));
    await renderDiscovery();

    await act(async () => {
      fireEvent.press(screen.getByTestId('btn-like'));
    });
    await finishSwipe();
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain('Juliana Ferraz');

    // E o novo cartão já aceita a próxima ação.
    fireEvent.press(screen.getByTestId('btn-pass'));
    await finishSwipe();
    expect(passProfile).toHaveBeenCalledWith(MOCK_PROFILES[1].id);
  });

  it('mostra estritamente 1 cartão por vez', async () => {
    await renderDiscovery();
    expect(screen.getAllByTestId('discovery-card', { includeHiddenElements: true })).toHaveLength(1);
    expect(screen.getAllByTestId('discovery-name', { includeHiddenElements: true })).toHaveLength(1);
    expect(screen.queryByTestId('discovery-card-1', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain(MOCK_PROFILES[0].name);

    await act(async () => {
      topCardProps().onSwipe('pass');
    });
    expect(screen.getAllByTestId('discovery-card', { includeHiddenElements: true })).toHaveLength(1);
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain(MOCK_PROFILES[1].name);
  });

  it('o swipe funciona em 100% dos perfis, do primeiro ao último', async () => {
    await renderDiscovery();
    for (let i = 0; i < MOCK_PROFILES.length; i += 1) {
      expect(screen.getByTestId('discovery-name').props.children.join('')).toContain(MOCK_PROFILES[i].name);
      await act(async () => {
        topCardProps().onSwipe(i % 2 === 0 ? 'like' : 'pass');
      });
    }
    expect(likeProfile.mock.calls.map((c) => c[0])).toEqual(
      MOCK_PROFILES.filter((_, i) => i % 2 === 0).map((p) => p.id)
    );
    expect(passProfile.mock.calls.map((c) => c[0])).toEqual(
      MOCK_PROFILES.filter((_, i) => i % 2 === 1).map((p) => p.id)
    );
    expect(screen.getByText('Você viu todo mundo')).toBeTruthy();
  });

  it('★ durante a saída do ♥ não perde a curtida nem pula dois perfis', async () => {
    await renderDiscovery();
    await act(async () => {
      fireEvent.press(screen.getByTestId('btn-like'));
      fireEvent.press(screen.getByTestId('btn-superlike'));
    });
    await finishSwipe();
    expect(likeProfile).toHaveBeenCalledWith(MOCK_PROFILES[0].id);
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain(MOCK_PROFILES[1].name);
  });

  it('★ durante a saída por arraste também espera a saída terminar', async () => {
    await renderDiscovery();
    // O cartão avisa o início da saída (arraste ou botão) antes de animar.
    await act(async () => {
      topCardProps().onSwipeStart?.('pass');
      fireEvent.press(screen.getByTestId('btn-superlike'));
    });
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain(MOCK_PROFILES[0].name);
  });

  it('onSwipe atrasado de um cartão que já não é o atual não age sobre o perfil errado', async () => {
    await renderDiscovery();
    const propsA = topCardProps();
    // O perfil A some (ex.: bloqueado) e B vira o atual...
    await act(async () => {
      propsA.onSwipe('pass', propsA.profile);
    });
    const propsB = topCardProps();
    expect(propsB.profile.id).toBe(MOCK_PROFILES[1].id);
    // ...e um aviso atrasado do cartão A não pode curtir B.
    await act(async () => {
      propsA.onSwipe('like', propsA.profile);
    });
    expect(likeProfile).not.toHaveBeenCalledWith(MOCK_PROFILES[1].id);
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain(MOCK_PROFILES[1].name);
  });

  it('perfil excluído (404) não mostra erro: só segue', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    likeProfile.mockRejectedValueOnce({ response: { status: 404, data: { message: 'Usuário não encontrado.' } } });
    await renderDiscovery();
    await act(async () => {
      fireEvent.press(screen.getByTestId('btn-like'));
    });
    await finishSwipe();
    expect(Alert.alert).not.toHaveBeenCalledWith('Não foi possível curtir', expect.anything());
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain(MOCK_PROFILES[1].name);
    warn.mockRestore();
  });

  it('match que chega depois abre o modal com o perfil curtido, não com o atual', async () => {
    let resolver;
    likeProfile.mockImplementationOnce(() => new Promise((resolve) => { resolver = resolve; }));
    await renderDiscovery();
    await act(async () => {
      fireEvent.press(screen.getByTestId('btn-like'));
    });
    await finishSwipe();
    fireEvent.press(screen.getByTestId('btn-pass'));
    await finishSwipe();
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain(MOCK_PROFILES[2].name);

    await act(async () => resolver(true));
    expect(screen.getByText("É um Match!")).toBeTruthy();
    expect(screen.getByText(new RegExp(MOCK_PROFILES[0].name))).toBeTruthy();
  });

  it('calcula a distância real (Haversine) quando há coordenadas (T028)', () => {
    // Perfis com lat/long (formato previsto para o backend do Discovery Engine).
    const nearby = { name: 'Perto', age: 26, latitude: -3.7172, longitude: -38.5005, kind: 'single' };
    const far = { name: 'Longe', age: 26, latitude: -3.7907, longitude: -38.5069, kind: 'single' };
    // Usuário em Fortaleza centro: Perto (~3,1 km) passa; Longe (~7 km) é cortado a 5 km.
    const user = { latitude: -3.7277, longitude: -38.5267 };
    expect(applyPreferences([nearby, far], { minAge: 18, maxAge: 35, maxDistanceKm: 5, gender: 'all' }, user).map((p) => p.name))
      .toEqual(['Perto']);
    // Sem localização do usuário e sem string "distance", a distância fica
    // infinita e o filtro corta de forma conservadora.
    expect(applyPreferences([nearby, far], { minAge: 18, maxAge: 35, maxDistanceKm: 2, gender: 'all' })).toEqual([]);
  });

  it('swipe no card aciona a mesma lógica dos botões (T032)', async () => {
    DiscoveryCard.mockClear();
    await renderDiscovery();

    const props = topCardProps();
    expect(typeof props.onSwipe).toBe('function');

    // O swipe para a direita usa a mesma API do botão Like.
    await act(async () => props.onSwipe('like'));
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain('Juliana Ferraz');
    expect(likeProfile).toHaveBeenCalledWith(MOCK_PROFILES[0].id);

    await act(async () => props.onSwipe('pass'));
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain('Julia Maria');
  });

  it('submits a report and hides the reported profile only after success (T036)', async () => {
    submitReport.mockResolvedValue({ message: 'Denúncia enviada com sucesso.' });
    await renderDiscovery();

    fireEvent.press(screen.getByTestId('btn-report-profile'));
    fireEvent.press(screen.getByTestId('report-reason-0'));
    fireEvent.press(screen.getByTestId('submit-report'));

    expect(submitReport).toHaveBeenCalledWith(
      MOCK_PROFILES[0].id,
      'Bullying ou perfil inadequado',
      ''
    );
    expect(await screen.findByText(/Juliana Ferraz/)).toBeTruthy();
  });

  it('keeps the profile visible when the report request fails', async () => {
    submitReport.mockRejectedValue(new Error('Network unavailable'));
    await renderDiscovery();

    fireEvent.press(screen.getByTestId('btn-report-profile'));
    fireEvent.press(screen.getByTestId('report-reason-0'));
    fireEvent.press(screen.getByTestId('submit-report'));

    expect(await screen.findByTestId('discovery-name')).toBeTruthy();
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain(
      'Julio e Talita'
    );
  });

  it('does not bring a previously viewed profile back when the last one is reported', async () => {
    submitReport.mockResolvedValue({ message: 'Denúncia enviada com sucesso.' });
    await renderDiscovery();

    // Cada cartão chama o próprio onSwipe (props do render mais recente).
    for (let i = 0; i < 3; i += 1) {
      await act(async () => {
        topCardProps().onSwipe('pass');
      });
    }
    expect(screen.getByTestId('discovery-name').props.children.join('')).toContain(
      'Sofia Espanha'
    );

    fireEvent.press(screen.getByTestId('btn-report-profile'));
    fireEvent.press(screen.getByTestId('report-reason-0'));
    fireEvent.press(screen.getByTestId('submit-report'));

    expect(await screen.findByText('Você viu todo mundo')).toBeTruthy();
  });
});

describe("Discovery — avatar do topo (foto real do usuário)", () => {
  it("hidrata o perfil ao montar (para exibir a foto real do Cloudinary)", async () => {
    await renderDiscovery();
    expect(fetchMyProfile).toHaveBeenCalled();
  });

  it("não usa mais a foto .jpeg fixa de teste no avatar do topo", async () => {
    await renderDiscovery();
    // Escopo: só o avatar do topo (os cards do baralho usam fotos do mock).
    const avatarBtn = screen.getByTestId("btn-my-avatar");
    const imgs = within(avatarBtn).UNSAFE_queryAllByType(Image);
    const temFotoFixa = imgs.some((img) => String(img.props?.source?.uri || "").includes("unsplash"));
    expect(temFotoFixa).toBe(false);
  });
});

describe("Discovery — atalho de Encontros", () => {
  it("botão de calendário abre a tela de Encontros", async () => {
    const { navigation } = await renderDiscovery();
    fireEvent.press(screen.getByTestId("btn-encontros"));
    expect(navigation.navigate).toHaveBeenCalledWith("Encontros");
  });
});

describe("Discovery — atalho de Comunidades", () => {
  const { Dimensions } = require("react-native");
  const { loadPreferences, DEFAULT_PREFERENCES } = require("../../src/services/searchPreferences");

  // Simula a largura de um celular (o Jest usa 750 por padrão).
  function comLargura(largura) {
    const janela = Dimensions.get("window");
    const tela = Dimensions.get("screen");
    Dimensions.set({ window: { ...janela, width: largura }, screen: { ...tela, width: largura } });
    return () => Dimensions.set({ window: janela, screen: tela });
  }

  it("botão circular de grupo, ao lado do calendário, abre as Comunidades", async () => {
    const { navigation } = await renderDiscovery();
    // Mesmo grupo do canto superior direito, logo depois do calendário.
    const acoes = within(screen.getByTestId("discovery-top-actions"));
    const ordem = acoes.getAllByRole("button").map((botao) => botao.props.testID);
    expect(ordem).toEqual(["btn-encontros", "btn-communities", "btn-filters"]);
    expect(screen.getByLabelText("Abrir comunidades")).toBeTruthy();
    fireEvent.press(screen.getByTestId("btn-communities"));
    expect(navigation.navigate).toHaveBeenCalledWith("Communities", { from: "Discovery" });
  });

  it("no celular a pílula de filtros vira só o ícone (não cobre o logo)", async () => {
    const restaurar = comLargura(390);
    try {
      await renderDiscovery();
      expect(within(screen.getByTestId("btn-filters")).queryByText("25 km")).toBeNull();
      expect(screen.queryByTestId("filters-active-dot")).toBeNull(); // sem filtro ativo
      expect(screen.getByTestId("btn-communities")).toBeTruthy();
      expect(screen.getByTestId("discovery-brand")).toBeTruthy();
    } finally {
      restaurar();
    }
  });

  it("com filtro ativo, o botão compacto mostra um ponto", async () => {
    loadPreferences.mockResolvedValueOnce({ ...DEFAULT_PREFERENCES, gender: "women" });
    const restaurar = comLargura(390);
    try {
      await renderDiscovery();
      expect(await screen.findByTestId("filters-active-dot")).toBeTruthy();
    } finally {
      restaurar();
    }
  });

  it("em tela larga (tablet) a pílula continua com o texto", async () => {
    await renderDiscovery();
    expect(within(screen.getByTestId("btn-filters")).getByText("25 km")).toBeTruthy();
  });
});

describe("Discovery — Super Match (★)", () => {
  const { fetchSuperQuota, superLikeUser } = require("../../src/services/likes");
  const cota = (used, extra = {}) => ({ limit: 2, used, remaining: 2 - used, nextResetAt: null, ...extra });

  it("★ com cota: envia o Super Match do perfil atual, avisa e o contador desce", async () => {
    fetchSuperQuota.mockResolvedValueOnce(cota(0));
    superLikeUser.mockResolvedValueOnce({ matched: false, isSuper: true, superQuota: cota(1) });
    await renderDiscovery();
    expect(await screen.findByText("2/2")).toBeTruthy();

    await act(async () => { fireEvent.press(screen.getByTestId("btn-superlike")); });
    expect(screen.getByTestId("super-feedback")).toHaveTextContent(/Super Match enviado! ★/);
    await finishSwipe();
    expect(superLikeUser).toHaveBeenCalledWith(MOCK_PROFILES[0].id);
    expect(likeProfile).not.toHaveBeenCalled();
    expect(screen.getByTestId("super-quota-badge")).toHaveTextContent("1/2");
  });

  it("★ sem cota: aviso no tema com o tempo de recarga e nada é enviado", async () => {
    const daqui = new Date(Date.now() + (3 * 60 + 20) * 60000).toISOString();
    fetchSuperQuota.mockResolvedValueOnce(cota(2, { remaining: 0, nextResetAt: daqui }));
    await renderDiscovery();
    expect(await screen.findByText("0/2")).toBeTruthy();

    await act(async () => { fireEvent.press(screen.getByTestId("btn-superlike")); });
    expect(screen.getByTestId("super-limit-notice")).toHaveTextContent(
      /Você já usou seus 2 Super Matches de hoje\. Próximo disponível em 3h (19|20)min\./
    );
    expect(superLikeUser).not.toHaveBeenCalled();
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(topCardProps().profile.id).toBe(MOCK_PROFILES[0].id);
  });

  it("Super Match que vira Match abre o modal com a tag ★ Super Match", async () => {
    fetchSuperQuota.mockResolvedValueOnce(cota(0));
    superLikeUser.mockResolvedValueOnce({ matched: true, conversationId: 9, isSuperMatch: true, superQuota: cota(1) });
    await renderDiscovery();
    await screen.findByText("2/2");
    await act(async () => { fireEvent.press(screen.getByTestId("btn-superlike")); });
    await finishSwipe();
    expect(await screen.findByTestId("match-celebration-super")).toHaveTextContent(/Super Match/);
  });

  it("pilha vazia: a barra (✕ ★ ♥) some", async () => {
    fetchCompatibleProfiles.mockResolvedValueOnce({ profiles: [], hasMore: false, total: 0 });
    render(<Discovery navigation={{ navigate: jest.fn(), goBack: jest.fn() }} />);
    expect(await screen.findByText("Nenhum perfil nos filtros atuais")).toBeTruthy();
    expect(screen.queryByTestId("discovery-actions")).toBeNull();
    expect(screen.queryByTestId("btn-superlike")).toBeNull();
    expect(screen.queryByTestId("btn-like")).toBeNull();
    expect(screen.queryByTestId("btn-pass")).toBeNull();
  });
});
