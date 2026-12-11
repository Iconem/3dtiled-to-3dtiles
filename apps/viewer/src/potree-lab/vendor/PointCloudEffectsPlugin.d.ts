// Types for the vendored PR #1792 plugin, for the main viewer's TypeScript. Delete with the folder.
export class PointCloudEffectsPlugin {
	constructor( options?: Record<string, unknown> );
	name: string;
	tiles: any;
	adaptivePointSize: boolean;
	pointScale: number;
	pointShape: 'square' | 'round' | 'sphere';
	minPointSize: number;
	maxPointSize: number;
	edlStrength: number;
	edlRadius: number;
	debugColorMode: string;
	init( tiles: any ): void;
	dispose(): void;
	processTileModel( scene: any, tile: any ): void;
	protected _applyToMaterial( material: any ): void;
}
