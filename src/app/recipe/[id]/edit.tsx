import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { RecipeForm } from '../../../components/RecipeForm';
import { Empty } from '../../../components/ui';
import { useApp } from '../../../state/AppContext';

export default function EditRecipe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { recipes } = useApp();
  const r = recipes.find((x) => x.id === id);
  if (!r) return <Empty title="Receta no encontrada" text="Puede que la hayas borrado." />;
  return <RecipeForm key={r.id} recipe={r} />;
}
