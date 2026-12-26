"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { CatalogItemResponse } from "@/api/generated/model/catalogItemResponse";
import { TranslateButton } from "@/components/ai/translate-button";
import { Modal } from "@/components/ui/dialog";
import { Button, Field, Input, Select } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import {
  CATALOG_NAME_CONTEXT,
  type CatalogCategory,
  type CatalogUnit,
  slugify,
  useCreateCatalogItem,
  useUpdateCatalogItem,
} from "@/lib/catalog-api";

const UNITS: Array<{ id: CatalogUnit; label: string }> = [
  { id: "GRAM", label: "Grams (g)" },
  { id: "MILLILITER", label: "Milliliters (ml)" },
  { id: "PIECE", label: "Pieces (pcs)" },
];

/** CATALOG-EDIT-1 — add or edit a catalog item, with Gemini translation of the name. */
export function CatalogItemDialog({
  open,
  item,
  categories,
  onClose,
}: {
  open: boolean;
  /** null = add a new item */
  item: CatalogItemResponse | null;
  categories: CatalogCategory[];
  onClose: () => void;
}) {
  const toast = useToast();
  const create = useCreateCatalogItem();
  const update = useUpdateCatalogItem();
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [names, setNames] = useState({ en: "", ru: "", hy: "" });
  const [categoryId, setCategoryId] = useState("");
  const [unit, setUnit] = useState<CatalogUnit>("GRAM");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSlugTouched(false);
    setSlug(item?.slug ?? "");
    setNames({ en: item?.nameEn ?? "", ru: item?.nameRu ?? "", hy: item?.nameHy ?? "" });
    setCategoryId(item?.categoryId ? String(item.categoryId) : "");
    setUnit(((item as { baseUnit?: CatalogUnit } | null)?.baseUnit ?? "GRAM") as CatalogUnit);
  }, [open, item]);

  const editing = Boolean(item);
  const saving = create.isPending || update.isPending;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = { en: names.en.trim(), ru: names.ru.trim(), hy: names.hy.trim() };
    if (!n.en || !n.ru || !n.hy) {
      return setError(
        "Fill in the name in all three languages — or press ✨ Translate to fill them from English.",
      );
    }
    if (!editing && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      return setError("Slug: lowercase letters, digits and dashes, e.g. fresh-milk.");
    }
    setError(null);
    const data = {
      nameEn: n.en,
      nameRu: n.ru,
      nameHy: n.hy,
      categoryId: categoryId || null,
      baseUnit: unit,
    };
    try {
      if (item) {
        await update.mutateAsync({ id: item.id, ...data });
        toast.success("Item saved");
      } else {
        await create.mutateAsync({ slug, ...data });
        toast.success("Item added");
      }
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the item"));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Edit ${item?.nameEn}` : "Add catalog item"}
      widthClass="max-w-xl"
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-gray-700">Name</p>
            <TranslateButton
              values={names}
              context={CATALOG_NAME_CONTEXT}
              onTranslated={(t) =>
                setNames({ en: t.en ?? names.en, ru: t.ru ?? names.ru, hy: t.hy ?? names.hy })
              }
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="English" htmlFor="ci-en" required>
              <Input
                id="ci-en"
                value={names.en}
                autoFocus
                onChange={(e) => {
                  setNames({ ...names, en: e.target.value });
                  if (!editing && !slugTouched) setSlug(slugify(e.target.value));
                }}
              />
            </Field>
            <Field label="Russian" htmlFor="ci-ru" required>
              <Input
                id="ci-ru"
                lang="ru"
                value={names.ru}
                onChange={(e) => setNames({ ...names, ru: e.target.value })}
              />
            </Field>
            <Field label="Armenian" htmlFor="ci-hy" required>
              <Input
                id="ci-hy"
                lang="hy"
                value={names.hy}
                onChange={(e) => setNames({ ...names, hy: e.target.value })}
              />
            </Field>
          </div>
        </div>

        <Field
          label="Slug"
          htmlFor="ci-slug"
          required={!editing}
          hint={
            editing
              ? "The slug is permanent — restaurants and imports refer to it."
              : "Made from the English name; used by CSV imports."
          }
        >
          <Input
            id="ci-slug"
            value={slug}
            disabled={editing}
            className="font-mono"
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value.toLowerCase());
            }}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Category" htmlFor="ci-cat">
            <Select id="ci-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.labelEn}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Unit" htmlFor="ci-unit" hint="How restaurants count this item in stock.">
            <Select
              id="ci-unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value as CatalogUnit)}
            >
              {UNITS.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {editing ? "Save" : "Add item"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
