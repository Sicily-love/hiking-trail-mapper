import 'maplibre-gl/dist/maplibre-gl.css';
import '../vendor/leaflet.js';
import '../styles/leaflet.css';
import './preview.css';
import {mount} from 'svelte';
import Preview from './Preview.svelte';
mount(Preview,{target:document.getElementById('preview-app')!});
