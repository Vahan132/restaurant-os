"use client";

import { useEffect, useState } from "react";
import { TranslateButton } from "@/components/ai/translate-button";
import { Modal } from "@/components/ui/dialog";
import { Button, Input } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import {
  CATALOG_CATEGORY_CONTEXT,
  type CatalogCategory,
  slugify,
  useCreateCatalogCategory,
  useUpdateCatalogCategory,
} from "@/lib/catalog-api";

type Labels = { en: string; ru: string; hy: string };

function CategoryRow({ category, canEdit }: { category: CatalogCategory; canEdit: boolean }) {
  const toast = useToast();
  const update = useUpdateCatalogCategory();
  const original: Labels = { en: category.labelEn, ru: category.labelRu, hy: category.labelHy };
  const [labels, setLabels] = useState<Labels>(original);
  useEffect(
    () => setLabels({ en: category.labelEn, ru: category.labelRu, hy: category.labelHy }),
    [category],
  );
  const dirty = labels.en !== original.en || labels.ru !== original.ru || labels.hy !== original.hy;

  async function save() {
    if (!labels.en.trim() || !labels.ru.trim() || !labels.hy.trim()) {
      return toast.error("Fill in all three languages");
    }
    try {
      await update.mutateAsync({
        id: category.id,
        labelEn: labels.en,
        labelRu: labels.ru,
        labelHy: labels.hy,
      });
      toast.success("Category saved");
    } catch (err) {
      toast.error("Could not save", getErrorMessage(err));
    }
  }

  return (
    <div className="space-y-2 border-b border-gray-100 py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <code className="text-xs text-gray-500">{category.slug}</code>
        <div className="ml-auto flex gap-2">
          {canEdit ? (
            <TranslateButton
              values={labels}
              context={CATALOG_CATEGORY_CONTEXT}
              onTranslated={(t) =>
                setLabels({ en: t.en ?? labels.en, ru: t.ru ?? labels.ru, hy: t.hy ?? labels.hy })
              }
            />
          ) : null}
          {dirty ? (
            <Button size="sm" onClick={save} loading={update.isPending}>
              Save
            </Button>
          ) : null}
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {(["en", "ru", "hy"] as const).map((l) => (
          <Input
            key={l}
            lang={l}
            aria-label={`${category.slug} ${l}`}
            value={labels[l]}
            disabled={!canEdit}
            onChange={(e) => setLabels({ ...labels, [l]: e.target.value })}
            placeholder={l.toUpperCase()}
          />
        ))}
      </div>
    </div>
  );
}

/** CATALOG-EDIT-1 — rename categories in every language and add new ones. */
export function CatalogCategoriesDialog({
  open,
  categories,
  canEdit,
  onClose,
}: {
  open: boolean;
  categories: CatalogCategory[];
  canEdit: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const create = useCreateCatalogCategory();
  const [draft, setDraft] = useState<Labels>({ en: "", ru: "", hy: "" });

  async function add() {
    const l = { en: draft.en.trim(), ru: draft.ru.trim(), hy: draft.hy.trim() };
    if (!l.en || !l.ru || !l.hy)
      return toast.error("Fill in all three languages", "Or press ✨ Translate.");
    const slug = slugify(l.en);
    if (!slug) return toast.error("The English name needs some Latin letters or digits");
    try {
      await create.mutateAsync({ slug, labelEn: l.en, labelRu: l.ru, labelHy: l.hy });
      setDraft({ en: "", ru: "", hy: "" });
      toast.success("Category added");
    } catch (err) {
      toast.error("Could not add the category", getErrorMessage(err));
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Catalog categories" widthClass="max-w-3xl">
      <div className="space-y-4">
        <div>
          {categories.map((c) => (
            <CategoryRow key={c.id} category={c} canEdit={canEdit} />
          ))}
          {!categories.length ? (
            <p className="py-6 text-center text-sm text-gray-500">No categories yet.</p>
          ) : null}
        </div>
        {canEdit ? (
          <div className="space-y-2 rounded-md bg-gray-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-gray-700">New category</p>
              <TranslateButton
                values={draft}
                context={CATALOG_CATEGORY_CONTEXT}
                onTranslated={(t) =>
                  setDraft({ en: t.en ?? draft.en, ru: t.ru ?? draft.ru, hy: t.hy ?? draft.hy })
                }
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <Input
                placeholder="English"
                value={draft.en}
                onChange={(e) => setDraft({ ...draft, en: e.target.value })}
              />
              <Input
                placeholder="Russian"
                lang="ru"
                value={draft.ru}
                onChange={(e) => setDraft({ ...draft, ru: e.target.value })}
              />
              <Input
                placeholder="Armenian"
                lang="hy"
                value={draft.hy}
                onChange={(e) => setDraft({ ...draft, hy: e.target.value })}
              />
            </div>
            <div className="flex justify-end">
              <Button size="sm" onClick={add} loading={create.isPending}>
                Add category
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
