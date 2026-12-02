import api from "../../src/services/api";
import {
  fetchConversationProfile,
  fetchConversations,
  findConversationContact,
  findConversationWithUser,
  normalizeProfile,
} from "../../src/services/conversations";

jest.mock("../../src/services/api", () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
  },
}));

describe("conversations service", () => {
  beforeEach(() => {
    api.get.mockReset();
  });

  it("fetches conversations from the authenticated conversations endpoint", async () => {
    const conversations = [
      {
        id: 8,
        name: "Ana Lima",
        img: "https://example.com/ana.jpg",
        timestamp: "Agora",
        lastMessage: "Oi!",
      },
    ];
    api.get.mockResolvedValue({ data: conversations });

    await expect(fetchConversations()).resolves.toEqual(conversations);
    expect(api.get).toHaveBeenCalledWith("/api/conversas");
  });

  it("rejects responses that do not match the endpoint contract", async () => {
    api.get.mockResolvedValue({ data: { conversations: [] } });

    await expect(fetchConversations()).rejects.toThrow(
      "A resposta da lista de conversas está em um formato inválido."
    );
  });
});


describe("busca de conversa para o Chat (T049 / modal de match)", () => {
  const LIST = [
    { id: 8, other_user_id: "u-ana", name: "Ana Lima", img: "https://example.com/ana.jpg" },
    { id: 9, other_user_id: "u-bruno", name: "Bruno", img: "" },
  ];

  beforeEach(() => {
    api.get.mockReset();
    api.get.mockResolvedValue({ data: LIST });
  });

  it("findConversationContact devolve o contato pelo id da conversa (aceita string)", async () => {
    await expect(findConversationContact("8")).resolves.toEqual({
      id: "u-ana",
      name: "Ana Lima",
      avatar: "https://example.com/ana.jpg",
    });
    await expect(findConversationContact(9)).resolves.toEqual({ id: "u-bruno", name: "Bruno", avatar: null });
  });

  it("findConversationWithUser acha a conversa do match pelo id do outro usuário", async () => {
    await expect(findConversationWithUser("u-bruno")).resolves.toEqual({
      conversationId: 9,
      contact: { id: "u-bruno", name: "Bruno", avatar: null },
    });
  });

  it("devolve null quando não existe (ex.: match desfeito) ou sem id", async () => {
    await expect(findConversationContact(999)).resolves.toBeNull();
    await expect(findConversationWithUser("ninguem")).resolves.toBeNull();
    await expect(findConversationWithUser(null)).resolves.toBeNull();
    await expect(findConversationContact("")).resolves.toBeNull();
  });
});

describe("perfil de quem está na conversa (Ver foto de perfil)", () => {
  beforeEach(() => {
    api.get.mockReset();
  });

  it("busca GET /api/conversas/:id/perfil e devolve o perfil com as fotos", async () => {
    api.get.mockResolvedValue({
      data: {
        conversation_id: 17,
        other_user: {
          id: "u2",
          name: "Ana Lima",
          relationship_label: "Casal",
          photos: ["https://res.cloudinary.com/x/a.jpg", "https://res.cloudinary.com/x/b.jpg"],
          foto_url: "https://res.cloudinary.com/x/a.jpg",
        },
      },
    });

    const perfil = await fetchConversationProfile(17);

    expect(api.get).toHaveBeenCalledWith("/api/conversas/17/perfil");
    expect(perfil.name).toBe("Ana Lima");
    expect(perfil.photos).toEqual(["https://res.cloudinary.com/x/a.jpg", "https://res.cloudinary.com/x/b.jpg"]);
    expect(perfil.foto_url).toBe("https://res.cloudinary.com/x/a.jpg");
  });

  it("sem id da conversa: erro claro e nenhuma chamada", async () => {
    await expect(fetchConversationProfile(null)).rejects.toThrow("Não foi possível identificar a conversa.");
    await expect(fetchConversationProfile("")).rejects.toThrow("Não foi possível identificar a conversa.");
    expect(api.get).not.toHaveBeenCalled();
  });

  it("normaliza: sem repetir fotos, sem vazios e sem perfil vira null", () => {
    expect(normalizeProfile(null)).toBeNull();
    expect(normalizeProfile({ name: "Bia" })).toEqual({ name: "Bia", photos: [], foto_url: null });
    expect(
      normalizeProfile({ photos: ["https://cdn/a.jpg", "", null, "https://cdn/a.jpg", "https://cdn/b.jpg"] }).photos
    ).toEqual(["https://cdn/a.jpg", "https://cdn/b.jpg"]);
  });
});
