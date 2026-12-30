import assert from 'node:assert/strict';
import { test } from 'node:test';
import { navigate, readLocation, resolveSpace } from '../src/navigation.js';

const spaces = [{id:'11'}, {id:'22'}];
test('una URL puede fijar el espacio en cualquiera de los módulos', () => {
  assert.deepEqual(readLocation('/proyectos?espacio=22'), {module:'projects',space:'22',project:'',filter:'all',search:'',cursor:'',task:'',from:'',to:'',relation:''});
  assert.equal(resolveSpace(spaces, '22', '11'), '22');
  assert.equal(resolveSpace(spaces, '99', '22'), '22');
});
test('al cambiar de espacio se conservan el módulo y se descartan filtros del anterior', () => {
  assert.equal(navigate('/tareas?espacio=11&proyecto=901&estado=pending&q=consulta&pagina=next', {space:'22'}), '/tareas?espacio=22');
  assert.equal(navigate('/proyectos?espacio=22', {module:'tasks', project:'12'}), '/tareas?espacio=22&proyecto=12');
});
