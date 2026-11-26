// Curtidas (mobile): contrato com a API, rótulo do botão por relação e o
// contador de "Quem curtiu você".
import api from "../../src/services/api";
import {
  fetchReceivedLikes,
  fetchUserProfile,
  getLikesCount,
  likeUser,
  passUser,
  relationAction,
  setLikesCount,
  subscribeLikesCount,
} from "../../src/services/likes";

jest.mock("../../src/services/api", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

beforeEach(() => {
  jest.clearAllMocks();
  setLikesCount(0);
});

describe("likes service", () => {
  it("curtir pela comunidade manda origem e comunidade para POST /api/interactions", async () => {
    api.post.mockResolvedValue({ data: { matched: false, status: "liked_by_me" } });
    await expect(likeUser("u1", { source: "community", communityId: 5 })).resolves.toEqual({ matched: false, status: "liked_by_me" });
    expect(api.post).toHaveBeenCalledWith("/api/interactions", { targetUserId: "u1", type: "like", source: "community", communityId: 5 });

    await passUser("u2");
    expect(api.post).toHaveBeenLastCalledWith("/api/interactions", { targetUserId: "u2", type: "pass", source: "discovery", communityId: null });
  });

  it("Quem curtiu você: lista vinda da API atualiza o contador", async () => {
    api.get.mockResolvedValue({ data: { count: 2, likes: [{ id: "a", photos: ["https://x/a.jpg"] }, { id: "b" }] } });
    const r = await fetchReceivedLikes();
    expect(api.get).toHaveBeenCalledWith("/api/interactions/received");
    expect(r.count).toBe(2);
    expect(r.likes[1].photos).toEqual([]);
    expect(getLikesCount()).toBe(2);
  });

  it("perfil de outra pessoa vem de GET /api/users/:id", async () => {
    api.get.mockResolvedValue({ data: { id: "u 1", relationshipWithMe: "liked_me", photos: [] } });
    const p = await fetchUserProfile("u 1");
    expect(api.get).toHaveBeenCalledWith("/api/users/u%201");
    expect(p.relationshipWithMe).toBe("liked_me");
  });

  it("botão contextual por relação", () => {
    expect(relationAction("none")).toMatchObject({ key: "like", label: "Curtir / Dar Match" });
    expect(relationAction("liked_me")).toMatchObject({ key: "like_back", label: "Curtir de volta (Dar Match)", highlight: true });
    expect(relationAction("liked_by_me")).toMatchObject({ key: "sent", label: "Curtida enviada", disabled: true });
    expect(relationAction("matched")).toMatchObject({ key: "chat", label: "Abrir chat privado" });
    expect(relationAction("self")).toBeNull();
  });

  it("contador avisa quem assina (e não repete o mesmo valor)", () => {
    const ouvinte = jest.fn();
    const sair = subscribeLikesCount(ouvinte);
    setLikesCount(3);
    setLikesCount(3);
    setLikesCount(-1);
    sair();
    setLikesCount(5);
    expect(ouvinte.mock.calls).toEqual([[3], [0]]);
  });
});
