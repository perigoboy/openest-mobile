// Interações sociais (mobile): perfil de membro com Stories + Curtir / Dar
// Match, participantes clicáveis, menu da mensagem do grupo (Ver perfil /
// Curtir), "Quem curtiu você" e quem confirmou presença nos eventos.
import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { ToastProvider } from "../../src/components";
import MemberProfileModal from "../../src/components/MemberProfileModal";
import { MembersSheet } from "../../src/components/communities/CommunitySheets";
import { LikesBanner, LikesIndicator } from "../../src/components/LikesShortcut";
import CommunityChat from "../../src/screens/Communities/CommunityChat";
import CommunityEvents from "../../src/screens/Communities/CommunityEvents";
import Likes from "../../src/screens/Likes";
import { fetchReceivedLikes, fetchUserProfile, likeUser, passUser, setLikesCount } from "../../src/services/likes";
import { fetchCommunity, fetchCommunityEvents, fetchGroupMembers, fetchGroupMessages, fetchMembers } from "../../src/services/communities";
import { navigateToChat } from "../../src/routes/navigationRef";

jest.mock("@expo/vector-icons", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return { Ionicons: (p) => React.createElement(Text, p, p.name) };
});
jest.mock("expo-linear-gradient", () => {
  const { View } = require("react-native");
  return { LinearGradient: View };
});
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));
jest.mock("../../src/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
jest.mock("../../src/routes/navigationRef", () => ({
  navigateToChat: jest.fn(() => true),
  navigateToLikes: jest.fn(() => true),
  navigateToCommunity: jest.fn(() => true),
}));

const mockSocket = {
  connected: true,
  on: jest.fn(),
  off: jest.fn(),
  emit: jest.fn((ev, _arg, ack) => {
    if (ev === "join_community_group" && typeof ack === "function") ack({ ok: true, can_send: true });
  }),
};
jest.mock("../../src/services/socket", () => ({ getSocket: () => mockSocket, SOCKET_ACK_TIMEOUT_MS: 8000 }));

jest.mock("../../src/services/likes", () => {
  const real = jest.requireActual("../../src/services/likes");
  return {
    ...real,
    likeUser: jest.fn(),
    passUser: jest.fn().mockResolvedValue({ matched: false, status: "passed" }),
    fetchUserProfile: jest.fn(),
    fetchReceivedLikes: jest.fn(),
    refreshLikesCount: jest.fn().mockResolvedValue(0),
  };
});

jest.mock("../../src/services/communities", () => {
  const real = jest.requireActual("../../src/services/communities");
  return {
    ...real,
    fetchCommunity: jest.fn(),
    fetchCommunityEvents: jest.fn(),
    rsvpCommunityEvent: jest.fn(),
    fetchMembers: jest.fn(),
    fetchRequests: jest.fn().mockResolvedValue([]),
    fetchGroupMembers: jest.fn(),
    fetchGroupMessages: jest.fn(),
    markGroupRead: jest.fn().mockResolvedValue({ ok: true }),
  };
});

const PERFIL_BIA = {
  id: "bia", name: "Bia Lima", age: 29, bio: "Amo praia", relationship_label: "Individual",
  photos: ["https://res.cloudinary.com/x/bia1.jpg", "https://res.cloudinary.com/x/bia2.jpg"], avatar: "https://res.cloudinary.com/x/bia1.jpg",
  commonCommunities: [{ id: 5, name: "teste2" }], relationshipWithMe: "none", conversationId: null,
};
const comToast = (ui) => render(<ToastProvider>{ui}</ToastProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  setLikesCount(0);
});

describe("Perfil do membro (Stories + Curtir / Dar Match)", () => {
  it("mostra fotos em Stories, nome, idade, formato, comunidade em comum e bio", async () => {
    fetchUserProfile.mockResolvedValue(PERFIL_BIA);
    comToast(<MemberProfileModal visible userId="bia" name="Bia Lima" community={{ id: 5, name: "teste2" }} onClose={jest.fn()} />);
    const rodape = await screen.findByTestId("member-profile-footer");
    expect(fetchUserProfile).toHaveBeenCalledWith("bia");
    expect(screen.getAllByTestId("stories-bar")).toHaveLength(2);
    expect(within(rodape).getByText("Bia Lima, 29")).toBeTruthy();
    expect(within(rodape).getByText("Individual")).toBeTruthy();
    expect(within(rodape).getByText("Comunidade em comum: teste2")).toBeTruthy();
    expect(within(rodape).getByText("Amo praia")).toBeTruthy();
  });

  it("'none': Curtir / Dar Match envia a curtida da comunidade e vira 'Curtida enviada'", async () => {
    fetchUserProfile.mockResolvedValue(PERFIL_BIA);
    likeUser.mockResolvedValue({ matched: false, status: "liked_by_me" });
    comToast(<MemberProfileModal visible userId="bia" name="Bia Lima" community={{ id: 5, name: "teste2" }} onClose={jest.fn()} />);
    fireEvent.press(await screen.findByTestId("member-profile-action-like"));
    await waitFor(() => expect(screen.getByTestId("member-profile-action-sent")).toBeTruthy());
    expect(likeUser).toHaveBeenCalledWith("bia", { source: "community", communityId: 5 });
    expect(screen.getByTestId("member-profile-feedback")).toHaveTextContent("Curtida enviada! O usuário será notificado.");
    expect(screen.getByTestId("member-profile-action-sent").props.accessibilityState.disabled).toBe(true);
  });

  it("'liked_me': Curtir de volta vira Match na hora e libera 'Abrir chat privado'", async () => {
    fetchUserProfile.mockResolvedValue({ ...PERFIL_BIA, relationshipWithMe: "liked_me" });
    likeUser.mockResolvedValue({ matched: true, status: "matched", conversationId: 77 });
    const onClose = jest.fn();
    comToast(<MemberProfileModal visible userId="bia" name="Bia Lima" onClose={onClose} />);
    const botao = await screen.findByTestId("member-profile-action-like_back");
    expect(botao).toHaveTextContent(/Curtir de volta \(Dar Match\)/);
    fireEvent.press(botao);
    fireEvent.press(await screen.findByTestId("member-profile-action-chat"));
    expect(onClose).toHaveBeenCalled();
    expect(navigateToChat).toHaveBeenCalledWith(77, { id: "bia", name: "Bia Lima", avatar: "https://res.cloudinary.com/x/bia1.jpg" });
  });
});

describe("É um Match! no perfil de membro e no chat de grupo", () => {
  it("perfil: curtir de volta abre o modal; 'Abrir chat' vai para a conversa", async () => {
    fetchUserProfile.mockResolvedValue({ ...PERFIL_BIA, relationshipWithMe: "liked_me" });
    likeUser.mockResolvedValue({ matched: true, status: "matched", conversationId: 55 });
    const onClose = jest.fn();
    comToast(<MemberProfileModal visible userId="bia" name="Bia Lima" community={{ id: 5, name: "teste2" }} onClose={onClose} />);
    const curtirDeVolta = await screen.findByTestId("member-profile-action-like_back");
    await act(async () => { fireEvent.press(curtirDeVolta); });
    expect(within(screen.getByTestId("match-celebration")).getByText("É um Match!")).toBeTruthy();
    fireEvent.press(screen.getByTestId("match-open-chat"));
    expect(onClose).toHaveBeenCalled();
    expect(navigateToChat).toHaveBeenCalledWith(55, expect.objectContaining({ id: "bia", name: "Bia Lima" }));
  });

  it("perfil: 'Depois' fecha só o modal e o botão vira 'Abrir chat privado'", async () => {
    fetchUserProfile.mockResolvedValue({ ...PERFIL_BIA, relationshipWithMe: "liked_me" });
    likeUser.mockResolvedValue({ matched: true, conversationId: 56 });
    comToast(<MemberProfileModal visible userId="bia" name="Bia Lima" onClose={jest.fn()} />);
    const curtirDeVolta = await screen.findByTestId("member-profile-action-like_back");
    await act(async () => { fireEvent.press(curtirDeVolta); });
    fireEvent.press(screen.getByTestId("match-later"));
    expect(screen.queryByTestId("match-celebration")).toBeNull();
    expect(screen.getByTestId("member-profile-action-chat")).toBeTruthy();
    expect(navigateToChat).not.toHaveBeenCalled();
  });
});

describe("Participantes da comunidade", () => {
  it("tocar num participante abre o perfil; eu mesmo não sou clicável", async () => {
    fetchMembers.mockResolvedValue([
      { id: "me", name: "Teste Tres", role: "admin", relationship_label: "Individual" },
      { id: "bia", name: "Bia Lima", role: "member" },
    ]);
    fetchUserProfile.mockResolvedValue(PERFIL_BIA);
    comToast(<MembersSheet visible community={{ id: 5, name: "teste2", is_admin: true }} onClose={jest.fn()} />);
    expect(await screen.findByText("Teste Tres (você)")).toBeTruthy();
    expect(screen.getByTestId("member-me").props.accessibilityState?.disabled).toBe(true);

    fireEvent.press(screen.getByTestId("member-bia"));
    expect(await screen.findByTestId("member-profile-footer")).toBeTruthy();
    expect(fetchUserProfile).toHaveBeenCalledWith("bia");
  });
});

describe("Chat de grupo — toque no nome do grupo abre os membros", () => {
  const navegacao = () => ({ navigate: jest.fn(), addListener: jest.fn(() => jest.fn()), isFocused: () => true });
  const MEMBROS = {
    community: { id: 5, name: "teste2" },
    group: { id: 11, name: "Geral", is_announcement: false, member_count: 3 },
    members: [
      { id: "ana", name: "Ana Souza", avatar: null, photos: [], role: "admin", relationship_label: "Casal", partner: null },
      { id: "bia", name: "Bia Lima", avatar: "https://res.cloudinary.com/x/bia1.jpg", photos: ["https://res.cloudinary.com/x/bia1.jpg"], role: "member", relationship_label: "Individual", partner: null },
      { id: "me", name: "Teste Tres", avatar: null, photos: [], role: "member", relationship_label: "Individual", partner: null },
    ],
  };
  const abrirGrupo = async (grupo = { id: 11, community_id: 5, name: "Geral", is_announcement: false, member_count: 3 }) => {
    fetchGroupMessages.mockResolvedValue({ group: grupo, can_send: true, pagination: { hasNext: false }, messages: [] });
    fetchGroupMembers.mockResolvedValue(MEMBROS);
    comToast(<CommunityChat navigation={navegacao()} route={{ params: { communityId: 5, groupId: 11 } }} />);
    return screen.findByTestId("community-chat-header-info");
  };

  it("cabeçalho clicável com o nome do grupo e '3 membros · toque para ver'", async () => {
    const cabecalho = await abrirGrupo();
    expect(cabecalho).toHaveTextContent(/Geral/);
    expect(screen.getByTestId("community-chat-header-subtitle")).toHaveTextContent("3 membros · toque para ver");
    expect(cabecalho.props.accessibilityRole).toBe("button");
    expect(cabecalho.props.accessibilityLabel).toMatch(/Geral/);
  });

  it("Avisos: o subtítulo lembra que só admins enviam (e o cabeçalho continua clicável)", async () => {
    const cabecalho = await abrirGrupo({ id: 11, community_id: 5, name: "Avisos", is_announcement: true, member_count: 1 });
    expect(screen.getByTestId("community-chat-header-subtitle")).toHaveTextContent("Só admins enviam · 1 membro");
    fireEvent.press(cabecalho);
    expect(await screen.findByTestId("group-members-sheet")).toBeTruthy();
  });

  it("tocar no nome abre 'Membros do grupo' com Admin e o formato; tocar num membro abre o perfil (Stories + Curtir)", async () => {
    fetchUserProfile.mockResolvedValue(PERFIL_BIA);
    likeUser.mockResolvedValue({ matched: false, status: "liked_by_me" });
    fireEvent.press(await abrirGrupo());

    const folha = await screen.findByTestId("group-members-sheet");
    expect(fetchGroupMembers).toHaveBeenCalledWith(5, 11);
    expect(within(folha).getByText("Membros do grupo")).toBeTruthy();
    expect(await within(folha).findByText("Geral · teste2")).toBeTruthy();
    expect(within(folha).getByText("3 membros")).toBeTruthy();
    expect(within(folha).getByText("Admin")).toBeTruthy();
    expect(within(folha).getByText("Casal")).toBeTruthy();
    expect(within(folha).getByText("Teste Tres (você)")).toBeTruthy();
    expect(screen.getByTestId("member-me").props.accessibilityState?.disabled).toBe(true);

    fireEvent.press(screen.getByTestId("member-bia"));
    expect(await screen.findByTestId("member-profile-footer")).toBeTruthy();
    expect(fetchUserProfile).toHaveBeenCalledWith("bia");
    expect(screen.getAllByTestId("stories-bar").length).toBeGreaterThan(0);
    fireEvent.press(await screen.findByTestId("member-profile-action-like"));
    await waitFor(() => expect(likeUser).toHaveBeenCalledWith("bia", { source: "community", communityId: 5 }));
  });

  it("sem a contagem ainda, o subtítulo só convida a tocar", async () => {
    await abrirGrupo({ id: 11, community_id: 5, name: "Geral", is_announcement: false });
    expect(screen.getByTestId("community-chat-header-subtitle")).toHaveTextContent("Toque para ver os membros");
  });
});

describe("Chat de grupo — menu da mensagem", () => {
  const MENSAGENS = {
    group: { id: 11, community_id: 5, name: "Geral", is_announcement: false },
    can_send: true,
    pagination: { hasNext: false },
    messages: [
      { id: 2, group_id: 11, type: "text", content: "Oi Regis", sender_id: "bia", sender: { name: "Bia Lima", relationship_label: "Individual" }, created_at: new Date().toISOString() },
      { id: 1, group_id: 11, type: "text", content: "Minha", sender_id: "me", sender: { name: "Eu" }, created_at: new Date().toISOString() },
    ],
  };
  const abrirChat = async () => {
    fetchGroupMessages.mockResolvedValue(MENSAGENS);
    const navigation = { navigate: jest.fn(), addListener: jest.fn(() => jest.fn()), isFocused: () => true };
    comToast(<CommunityChat navigation={navigation} route={{ params: { communityId: 5, groupId: 11 } }} />);
    await screen.findByText("Oi Regis");
    return navigation;
  };

  it("mensagem de outra pessoa: Responder, Copiar, Ver perfil e Curtir / Dar Match", async () => {
    fetchUserProfile.mockResolvedValue(PERFIL_BIA);
    likeUser.mockResolvedValue({ matched: false });
    await abrirChat();
    fireEvent(screen.getByText("Oi Regis"), "longPress");
    await waitFor(() => expect(fetchUserProfile).toHaveBeenCalledWith("bia"));
    expect(screen.getByTestId("community-action-reply")).toBeTruthy();
    expect(screen.getByTestId("community-action-copy")).toBeTruthy();
    expect(screen.getByTestId("community-action-profile")).toBeTruthy();
    expect(screen.getByTestId("community-action-like")).toHaveTextContent(/Curtir \/ Dar Match/);

    await act(async () => { fireEvent.press(screen.getByTestId("community-action-like")); });
    expect(likeUser).toHaveBeenCalledWith("bia", { source: "community", communityId: 5 });
    expect(await screen.findByText("Curtida enviada! Bia Lima será notificado(a).")).toBeTruthy();
  });

  it("Ver perfil abre o perfil (Stories) do autor", async () => {
    fetchUserProfile.mockResolvedValue(PERFIL_BIA);
    await abrirChat();
    fireEvent(screen.getByText("Oi Regis"), "longPress");
    fireEvent.press(await screen.findByTestId("community-action-profile"));
    expect(await screen.findByTestId("member-profile-footer")).toBeTruthy();
  });

  it("com Match: vira 'Mensagem privada'; quem me curtiu: 'Curtir de volta'", async () => {
    fetchUserProfile.mockResolvedValueOnce({ ...PERFIL_BIA, relationshipWithMe: "matched", conversationId: 9 });
    const nav = await abrirChat();
    fireEvent(screen.getByText("Oi Regis"), "longPress");
    fireEvent.press(await screen.findByTestId("community-action-private"));
    expect(nav.navigate).toHaveBeenCalledWith("Chat", { conversationId: 9, contact: { id: "bia", name: "Bia Lima", avatar: null } });
  });

  it("minha própria mensagem não tem Ver perfil nem Curtir", async () => {
    await abrirChat();
    fireEvent(screen.getByText("Minha"), "longPress");
    expect(screen.getByTestId("community-action-reply")).toBeTruthy();
    expect(screen.queryByTestId("community-action-profile")).toBeNull();
    expect(screen.queryByTestId("community-action-like")).toBeNull();
    expect(fetchUserProfile).not.toHaveBeenCalled();
  });
});

describe("Eventos da comunidade — quem vai", () => {
  it("mostra avatares e nomes; a lista 'Quem vai' abre o perfil da pessoa", async () => {
    fetchCommunity.mockResolvedValue({ id: 5, name: "teste2", is_admin: true });
    fetchCommunityEvents.mockResolvedValue({
      upcoming: [{
        id: 90, title: "eu e regis", event_date: new Date(Date.now() + 86400000).toISOString(), going: false, going_count: 2,
        confirmedCount: 2, confirmedUsers: [{ id: "tres", name: "Teste Tres" }, { id: "regis", name: "Regis Lindão", relationship_label: "Casal" }],
      }],
      past: [],
    });
    fetchUserProfile.mockResolvedValue({ ...PERFIL_BIA, id: "regis", name: "Regis Lindão" });
    const navigation = { navigate: jest.fn(), addListener: jest.fn(() => jest.fn()) };
    comToast(<CommunityEvents navigation={navigation} route={{ params: { communityId: 5 } }} />);

    const linha = await screen.findByTestId("event-going-90");
    expect(linha).toHaveTextContent(/Vão: Teste Tres e Regis Lindão/);
    expect(screen.getByTestId("event-count-90")).toHaveTextContent("2 confirmados");

    fireEvent.press(linha);
    const folha = await screen.findByTestId("who-is-going-sheet");
    expect(within(folha).getByText("Regis Lindão")).toBeTruthy();
    expect(within(folha).getByText("Casal")).toBeTruthy();
    fireEvent.press(screen.getByTestId("going-regis"));
    expect(await screen.findByTestId("member-profile-footer")).toBeTruthy();
    expect(fetchUserProfile).toHaveBeenCalledWith("regis");
  });
});

describe("Quem curtiu você", () => {
  const LIKES = [
    { id: "bia", name: "Bia Lima", age: 29, avatar: null, photos: ["a", "b"], relationship_label: "Individual", source: "community", communityId: 5, communityName: "teste2" },
    { id: "caio", name: "Caio", age: 31, avatar: null, photos: [], source: "discovery", communityName: null },
  ];
  const abrir = async () => {
    fetchReceivedLikes.mockResolvedValue({ count: 2, likes: LIKES });
    const navigation = { navigate: jest.fn(), addListener: jest.fn(() => jest.fn()) };
    comToast(<Likes navigation={navigation} route={{ params: { from: "Matches" } }} />);
    await screen.findByText("Bia Lima, 29");
    return navigation;
  };

  it("lista quem curtiu, com selo da comunidade de origem", async () => {
    await abrir();
    expect(screen.getByText("2 curtidas esperando resposta")).toBeTruthy();
    expect(screen.getByTestId("like-community-bia")).toHaveTextContent(/Curtiu em teste2/);
    expect(screen.queryByTestId("like-community-caio")).toBeNull();
  });

  it("Passar (X) tira da lista; Dar Match (♥) avisa do Match e abre o chat", async () => {
    const nav = await abrir();
    await act(async () => { fireEvent.press(screen.getByTestId("like-pass-caio")); });
    expect(passUser).toHaveBeenCalledWith("caio", {});
    expect(screen.queryByText("Caio, 31")).toBeNull();

    likeUser.mockResolvedValue({ matched: true, conversationId: 40 });
    const alerta = jest.spyOn(Alert, "alert");
    await act(async () => { fireEvent.press(screen.getByTestId("like-match-bia")); });
    expect(likeUser).toHaveBeenCalledWith("bia", { source: "community", communityId: 5 });

    // Modal estilizado do Openest (nada de Alert nativo branco).
    expect(alerta).not.toHaveBeenCalled();
    const modal = screen.getByTestId("match-celebration");
    expect(within(modal).getByText("É um Match!")).toBeTruthy();
    expect(within(modal).getByText(/curtiram um ao outro. Agora vocês já podem conversar no privado./)).toBeTruthy();
    expect(within(modal).getByText("Bia Lima")).toBeTruthy();
    expect(screen.getByTestId("match-celebration-me")).toBeTruthy();
    expect(screen.getByTestId("match-celebration-other")).toBeTruthy();
    expect(screen.getByTestId("match-later")).toBeTruthy();

    fireEvent.press(screen.getByTestId("match-open-chat"));
    expect(nav.navigate).toHaveBeenCalledWith("Chat", { conversationId: 40, contact: { id: "bia", name: "Bia Lima", avatar: null } });
    expect(screen.queryByTestId("match-celebration")).toBeNull();
    expect(screen.getByTestId("likes-empty")).toBeTruthy();
    alerta.mockRestore();
  });

  it("'Depois' fecha o modal do Match e fica na tela", async () => {
    const nav = await abrir();
    likeUser.mockResolvedValue({ matched: true, conversationId: 41 });
    await act(async () => { fireEvent.press(screen.getByTestId("like-match-caio")); });
    fireEvent.press(screen.getByTestId("match-later"));
    expect(screen.queryByTestId("match-celebration")).toBeNull();
    expect(nav.navigate).not.toHaveBeenCalledWith("Chat", expect.anything());
    expect(screen.getByText("Bia Lima, 29")).toBeTruthy();
  });

  it("Ver fotos abre os Stories da pessoa", async () => {
    fetchUserProfile.mockResolvedValue({ ...PERFIL_BIA, relationshipWithMe: "liked_me" });
    await abrir();
    fireEvent.press(screen.getByTestId("like-photos-bia"));
    expect(await screen.findByTestId("member-profile-action-like_back")).toBeTruthy();
  });

  it("Passar/Dar Match com a faixa de Conversas montada: contador acompanha SEM 'Cannot update a component (LikesBanner)'", async () => {
    // No app, a aba Conversas (com o <LikesBanner>) continua montada enquanto
    // "Quem curtiu você" está aberta. Antes o contador era publicado DENTRO do
    // updater do setLikes, durante a renderização de <Likes>.
    const erros = jest.spyOn(console, "error").mockImplementation(() => {});
    // Igual ao serviço real: buscar a lista também publica o contador.
    fetchReceivedLikes.mockImplementation(async () => {
      setLikesCount(LIKES.length);
      return { count: LIKES.length, likes: LIKES };
    });
    likeUser.mockResolvedValue({ matched: true, conversationId: 40 });
    const navigation = { navigate: jest.fn(), addListener: jest.fn(() => jest.fn()) };
    comToast(
      <>
        <LikesBanner onPress={jest.fn()} />
        <Likes navigation={navigation} route={{ params: { from: "Matches" } }} />
      </>
    );
    await screen.findByText("Bia Lima, 29");
    await waitFor(() => expect(screen.getByTestId("likes-count")).toHaveTextContent("2"));

    await act(async () => { fireEvent.press(screen.getByTestId("like-pass-caio")); });
    expect(screen.getByTestId("likes-count")).toHaveTextContent("1");
    await act(async () => { fireEvent.press(screen.getByTestId("like-match-bia")); });
    expect(screen.queryByTestId("likes-count")).toBeNull(); // 0 → a faixa some

    const renderizacao = erros.mock.calls.filter((args) => /Cannot update a component/.test(String(args[0])));
    expect(renderizacao).toEqual([]);
    erros.mockRestore();
  });

  it("erro ao carregar NÃO zera o contador das outras telas", async () => {
    setLikesCount(4);
    fetchReceivedLikes.mockRejectedValue(new Error("offline"));
    const navigation = { navigate: jest.fn(), addListener: jest.fn(() => jest.fn()) };
    comToast(
      <>
        <LikesBanner onPress={jest.fn()} />
        <Likes navigation={navigation} route={{ params: { from: "Matches" } }} />
      </>
    );
    await waitFor(() => expect(fetchReceivedLikes).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.getByTestId("likes-count")).toHaveTextContent("4");
  });

  it("atalhos: banner em Conversas e indicador em Comunidades com o contador ao vivo", async () => {
    const abrirLista = jest.fn();
    render(
      <>
        <LikesBanner onPress={abrirLista} />
        <LikesIndicator onPress={abrirLista} />
      </>
    );
    expect(screen.queryByTestId("likes-count")).toBeNull();
    act(() => setLikesCount(3));
    expect(screen.getByTestId("likes-count")).toHaveTextContent("3");
    expect(screen.getByTestId("likes-indicator-count")).toHaveTextContent("3");
    expect(screen.getByText("3 pessoas curtiram seu perfil · dê Match de volta")).toBeTruthy();
    fireEvent.press(screen.getByTestId("open-likes"));
    expect(abrirLista).toHaveBeenCalled();
  });
});

describe("Quem curtiu você — Super Match no topo", () => {
  it("★ fica antes das curtidas comuns, com borda âmbar e selo; Match vira Super Match", async () => {
    fetchReceivedLikes.mockResolvedValue({
      count: 2,
      likes: [
        { id: "comum", name: "Comum", age: 30, avatar: null, photos: [], is_super: false },
        { id: "estrela", name: "Estrela", age: 27, avatar: null, photos: [], is_super: true },
      ],
    });
    const navigation = { navigate: jest.fn(), addListener: jest.fn(() => jest.fn()) };
    comToast(<Likes navigation={navigation} route={{ params: { from: "Matches" } }} />);
    await screen.findByText("Estrela, 27");

    const cards = screen.getAllByTestId(/^like-(comum|estrela)$/).map((c) => c.props.testID);
    expect(cards).toEqual(["like-estrela", "like-comum"]);
    expect(screen.getByTestId("like-super-estrela")).toHaveTextContent(/Super Match/);
    expect(screen.queryByTestId("like-super-comum")).toBeNull();
    const estilo = require("react-native").StyleSheet.flatten(screen.getByTestId("like-estrela").props.style);
    expect(estilo.borderColor).toBe("#F59E0B");

    likeUser.mockResolvedValue({ matched: true, conversationId: 50, isSuperMatch: true });
    await act(async () => { fireEvent.press(screen.getByTestId("like-match-estrela")); });
    expect(screen.getByTestId("match-celebration-super")).toBeTruthy();
  });
});
