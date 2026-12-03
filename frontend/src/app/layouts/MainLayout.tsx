import React, { useEffect } from 'react';
import { Header } from '@/app/layouts/Header';
import { useThemeStore } from '@/shared/store/useThemeStore';

export interface MainLayoutProps {
	children: React.ReactNode;
	allowScroll?: boolean; // Habilita el desplazamiento en vistas con contenido extenso
}

export const MainLayout: React.FC<MainLayoutProps> = ({
	children,
	allowScroll = false,
}) => {
	const { currentTheme, showCharacterBackground } = useThemeStore();

	// Aplica el tema cromático seleccionado en el atributo data-theme global
	useEffect(() => {
		document.documentElement.setAttribute('data-theme', currentTheme);
	}, [currentTheme]);

	return (
		<div className={`min-h-screen bg-app text-primary flex flex-col relative ${allowScroll ? 'overflow-y-auto' : 'overflow-hidden'}`}>
			{/* Header Fijo Superior */}
			<Header />

			{/* Área Principal de Trabajo */}
			<main className="flex-1 w-full max-w-7xl mx-auto px-4 py-6 z-10">
				{children}
			</main>

			{/* Personajes flotantes de fondo en las esquinas inferiores */}
			{showCharacterBackground && (
				<div className="fixed inset-0 pointer-events-none select-none z-0 overflow-hidden">
					<div className="absolute -bottom-4 -left-4 text-7xl sm:text-8xl opacity-20 filter drop-shadow">
						🦕
					</div>
					<div className="absolute -bottom-4 -right-4 text-7xl sm:text-8xl opacity-20 filter drop-shadow">
						⭐
					</div>
				</div>
			)}
		</div>
	);
};