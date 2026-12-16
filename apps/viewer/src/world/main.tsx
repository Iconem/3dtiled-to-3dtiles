import { createRoot } from 'react-dom/client';
import { NuqsAdapter } from 'nuqs/adapters/react';
import { useViewerStore } from '@/state/store';
import WorldApp, { HANDHELD } from './WorldApp';
import '@/index.css';

// This page's own defaults, set before useUrlSettings takes them as the values a link leaves out.
// Error target: the mosaic holds meshes, clouds and splats, and one value serves them all; a phone gets lighter tiles.
useViewerStore.setState({ terrainMode: 'mapterhorn-ellipsoid', basemap: 'esri-sat', maxSSE: HANDHELD ? 5 : 4 });

// No StrictMode, as in the main app: a WebGL context is not worth mounting twice.
createRoot(document.getElementById('root')!).render(<NuqsAdapter><WorldApp /></NuqsAdapter>);
