import type { Subject } from './api';

export type ReceiverField = { key: string; label: string; type?: string; multiline?: boolean };

export function fieldsFor(kind: Subject['kind'], es: boolean): ReceiverField[] {
  const common: ReceiverField[] = [
    { key: 'allergies', label: es ? 'Alergias conocidas' : 'Known allergies', multiline: true },
    { key: 'care_preferences', label: es ? 'Preferencias de cuidado' : 'Care preferences', multiline: true },
  ];
  const specific: Record<Subject['kind'], ReceiverField[]> = {
    person: [{ key: 'birth_date', label: es ? 'Fecha de nacimiento' : 'Date of birth', type: 'date' }],
    pet: [
      { key: 'species', label: es ? 'Especie' : 'Species' },
      { key: 'breed', label: es ? 'Raza' : 'Breed' },
      { key: 'birth_date', label: es ? 'Fecha de nacimiento' : 'Date of birth', type: 'date' },
      { key: 'size', label: es ? 'Tamaño' : 'Size' },
    ],
    place: [{ key: 'address_text', label: es ? 'Dirección' : 'Address', multiline: true }],
    object: [
      { key: 'category', label: es ? 'Categoría' : 'Category' },
      { key: 'description', label: es ? 'Descripción' : 'Description', multiline: true },
    ],
  };
  return [...specific[kind], ...(kind === 'object' ? [common[1]] : common)];
}
