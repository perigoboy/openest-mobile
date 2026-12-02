import api from "./api";
import { resolveMediaUrl } from "../utils/mediaUrl";

export async function fetchConversations() {
  const { data } = await api.get("/api/conversas");
  if (!Array.isArray(data)) {
    throw new Error("A resposta da lista de conversas está em um formato inválido.");
  }
  // Foto do contato acessível também pelo celular (ver utils/mediaUrl).
  return data.map((conversation) =>
    conversation && conversation.img
      ? { ...conversation, img: resolveMediaUrl(conversation.img) || conversation.img }
      : conversation
  );
}

function toContact(conversation) {
  return {
    id: conversation.other_user_id ?? null,
    name: conversation.name || null,
    avatar: conversation.img || null,
  };
}

// Modal "It's a Match!" da Descoberta: só temos o perfil (id do outro
// usuário). A conversa é criada junto com o match no backend, então basta
// achá-la na lista. Devolve { conversationId, contact } ou null.
export async function findConversationWithUser(userId) {
  if (userId == null || userId === "") return null;
  const conversations = await fetchConversations();
  const conversation = conversations.find((c) => String(c.other_user_id) === String(userId));
  if (!conversation) return null;
  return { conversationId: conversation.id, contact: toContact(conversation) };
}

// Perfil público de quem está do outro lado (fotos, bio, idade, formato de
// relacionamento...), no formato da API. Fotos acessíveis pelo celular e sem
// repetição (localhost → IP da API pode igualar duas URLs).
export function normalizeProfile(profile) {
  if (!profile) return null;
  const photos = Array.isArray(profile.photos)
    ? [...new Set(profile.photos.map((url) => resolveMediaUrl(url) || url).filter(Boolean))]
    : [];
  return { ...profile, photos, foto_url: photos[0] || null };
}

// "Ver foto de perfil" no Chat: GET /api/conversas/:id/perfil (só para quem
// participa da conversa). Sempre busca na hora: as fotos podem ter mudado.
export async function fetchConversationProfile(conversationId) {
  if (conversationId == null || conversationId === "") {
    throw new Error("Não foi possível identificar a conversa.");
  }
  const { data } = await api.get(`/api/conversas/${encodeURIComponent(conversationId)}/perfil`);
  return normalizeProfile(data?.other_user);
}

// T049 — Ao abrir o Chat por uma notificação, só temos o id da conversa.
// Busca na lista de conversas o contato (outro usuário) para o cabeçalho.
// Devolve null se a conversa não existir mais (ex.: match desfeito).
export async function findConversationContact(conversationId) {
  if (conversationId == null || conversationId === "") return null;
  const conversations = await fetchConversations();
  const conversation = conversations.find((c) => String(c.id) === String(conversationId));
  if (!conversation) return null;
  return toContact(conversation);
}
