// Serviço das Comunidades (mobile): rotas, corpo das chamadas e envio de texto
// pelo socket (com confirmação) ou pela API REST quando o socket está fora.
import api from "../../src/services/api";
import { getSocket } from "../../src/services/socket";
import {
  addMatchesToCommunity,
  apiError,
  createCommunity,
  fetchEligibleMatches,
  listCommunities,
  rsvpCommunityEvent,
  sendGroupImage,
  sendGroupText,
} from "../../src/services/communities";

jest.mock("../../src/services/api", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));
jest.mock("../../src/services/socket", () => ({ getSocket: jest.fn(), SOCKET_ACK_TIMEOUT_MS: 50 }));

beforeEach(() => {
  jest.clearAllMocks();
  getSocket.mockReturnValue(null);
});

describe("communities service", () => {
  it("lista (minhas, pedidos, descobrir) com os filtros da tela", async () => {
    api.get.mockResolvedValue({ data: { mine: [{ id: 1, name: "A" }], pending: [], discover: [{ id: 2, name: "B" }] } });
    const r = await listCommunities({ category: "Casais", q: "rec" });
    expect(api.get).toHaveBeenCalledWith("/api/communities", { params: { category: "Casais", q: "rec" } });
    expect(r.mine[0].name).toBe("A");
    expect(r.discover[0].name).toBe("B");
  });

  it("cria comunidade já com os Matches escolhidos", async () => {
    api.post.mockResolvedValue({ data: { id: 9, name: "Casais", avatar_url: null } });
    await createCommunity({ name: "Casais", initialMemberIds: ["u1", "u2"] });
    expect(api.post).toHaveBeenCalledWith("/api/communities", { name: "Casais", initialMemberIds: ["u1", "u2"] });
  });

  it("Matches elegíveis e adicionar pela rota from-matches", async () => {
    api.get.mockResolvedValue({ data: { can_add: true, matches: [{ id: "u1", name: "Bia", avatar: null }] } });
    const r = await fetchEligibleMatches(5);
    expect(api.get).toHaveBeenCalledWith("/api/communities/5/eligible-matches");
    expect(r).toEqual({ canAdd: true, matches: [{ id: "u1", name: "Bia", avatar: null }] });

    api.post.mockResolvedValue({ data: { added: [{ id: "u1" }], already_members: [] } });
    await addMatchesToCommunity(5, ["u1"]);
    expect(api.post).toHaveBeenCalledWith("/api/communities/5/members/from-matches", { userIds: ["u1"] });
  });

  it("não chama a API para adicionar sem ninguém selecionado", async () => {
    await expect(addMatchesToCommunity(5, [])).rejects.toThrow("Selecione pelo menos uma pessoa.");
    expect(api.post).not.toHaveBeenCalled();
  });

  it("texto vai pelo socket quando conectado (com confirmação)", async () => {
    const emit = jest.fn((_ev, payload, ack) => ack({ ok: true, message: { id: 7, group_id: 3, content: payload.content, media_url: null } }));
    getSocket.mockReturnValue({ connected: true, emit });
    const msg = await sendGroupText(5, 3, "oi", 2);
    expect(emit).toHaveBeenCalledWith("send_community_message", { group_id: 3, content: "oi", reply_to_id: 2 }, expect.any(Function));
    expect(msg.id).toBe(7);
    expect(api.post).not.toHaveBeenCalled();
  });

  it("socket recusou (ex.: Avisos sem ser admin): erro com status e mensagem da API", async () => {
    const emit = jest.fn((_ev, _p, ack) => ack({ ok: false, status: 403, error: "Apenas administradores podem enviar mensagens neste canal." }));
    getSocket.mockReturnValue({ connected: true, emit });
    const erro = await sendGroupText(5, 3, "oi").catch((e) => e);
    expect(erro.response.status).toBe(403);
    expect(apiError(erro)).toBe("Apenas administradores podem enviar mensagens neste canal.");
  });

  it("sem socket: usa a API REST", async () => {
    api.post.mockResolvedValue({ data: { id: 8, group_id: 3, content: "oi" } });
    await sendGroupText(5, 3, "oi");
    expect(api.post).toHaveBeenCalledWith("/api/communities/5/groups/3/messages", { content: "oi", reply_to_id: null });
  });

  it("foto: multipart com legenda e visualização única", async () => {
    api.post.mockResolvedValue({ data: { id: 10, type: "view_once", media_url: null } });
    await sendGroupImage(5, 3, { uri: "file:///foto.jpg" }, { caption: "oi", viewOnce: true });
    const [url, form] = api.post.mock.calls[0];
    expect(url).toBe("/api/communities/5/groups/3/messages/image");
    expect(form).toBeInstanceOf(FormData);
  });

  it("confirmar presença no evento", async () => {
    api.post.mockResolvedValue({ data: { id: 4, going: true, going_count: 2 } });
    await rsvpCommunityEvent(5, 4, true);
    expect(api.post).toHaveBeenCalledWith("/api/communities/5/events/4/rsvp", { going: true });
  });
});
