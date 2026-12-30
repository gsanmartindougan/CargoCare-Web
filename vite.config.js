import { defineConfig } from 'vite';

const target = {target: process.env.CARGOCARE_API_ORIGIN || 'http://127.0.0.1:8085', changeOrigin:true};
const proxy = {'/v1':{...target,ws:true}, '^/health/(live|ready)$':target};
export default defineConfig({server:{host:'127.0.0.1',port:4175,strictPort:true,proxy},preview:{host:'127.0.0.1',proxy},esbuild:{jsx:'automatic'}});
