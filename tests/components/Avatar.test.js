// tests/components/Avatar.test.js
// Avatar sem foto mostra as iniciais — inclusive quando o nome chega null
// (antes `null.trim()` derrubava a tela que mostrava o avatar).
import React from 'react';
import { render, screen } from '@testing-library/react-native';
import Avatar from '../../src/components/Avatar';

it('sem foto: iniciais do nome (duas palavras)', () => {
  render(<Avatar name="Ana Souza" />);
  expect(screen.getByText('AS')).toBeTruthy();
});

it.each([
  ['null', null],
  ['vazio', ''],
  ['ausente', undefined],
])('nome %s não quebra: mostra "?"', (_rotulo, nome) => {
  render(<Avatar name={nome} />);
  expect(screen.getByText('?')).toBeTruthy();
});

it('uri vazia ("") não renderiza <Image> (aviso do Android): cai nas iniciais', () => {
  render(<Avatar uri="" name="Bia" />);
  expect(screen.queryByTestId('avatar-image')).toBeNull();
  expect(screen.getByText('B')).toBeTruthy();
});

it('com foto: renderiza a imagem', () => {
  render(<Avatar uri="https://res.cloudinary.com/x/a.jpg" name="Bia" />);
  expect(screen.getByTestId('avatar-image')).toBeTruthy();
});
