import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { confirmar } from '@/shared/ui/confirmar';

describe('confirmar', () => {
  it('pregunta con un diálogo propio (sin «localhost dice») y responde sí al aceptar', async () => {
    const respuesta = confirmar('¿Generar la tarjeta de Ana?', { titulo: 'Generar tarjeta', aceptar: 'Generar tarjeta' });
    const dialogo = await screen.findByRole('dialog', { name: 'Generar tarjeta' });
    expect(dialogo).toHaveTextContent('¿Generar la tarjeta de Ana?');

    await userEvent.click(screen.getByRole('button', { name: 'Generar tarjeta' }));

    await expect(respuesta).resolves.toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('responde no al cancelar, con la X o con Escape', async () => {
    const cancelar = confirmar('¿Eliminar?');
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await expect(cancelar).resolves.toBe(false);

    const conEscape = confirmar('¿Eliminar?');
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await expect(conEscape).resolves.toBe(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
