import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { IngredientForm } from '../../components/IngredientForm';
import { Empty } from '../../components/ui';
import { useApp } from '../../state/AppContext';

export default function EditIngredient() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ingredients } = useApp();
  const ing = ingredients.find((i) => i.id === id);
  if (!ing) return <Empty title="Ingrediente no encontrado" text="Puede que lo hayas borrado." />;
  return <IngredientForm key={ing.id} ingredient={ing} />;
}
