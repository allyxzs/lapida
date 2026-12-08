"""Pure transformations; DuckDB is used to infer CSV dialect and ingest records."""
from __future__ import annotations

import csv
import io
import os
import tempfile
from dataclasses import dataclass
from typing import Any, Literal

import duckdb
from pydantic import BaseModel, Field

MAX_BYTES = 20 * 1024 * 1024
MAX_ROWS = 50_000
MAX_STEPS = 30
PREVIEW_ROWS = 10

Operation = Literal["trim", "lower", "upper", "fill", "replace", "drop_duplicates", "filter", "rename"]


class Step(BaseModel):
    op: Operation
    column: str | None = None
    value: str | None = None
    replacement: str | None = None


class Recipe(BaseModel):
    version: Literal[1] = 1
    steps: list[Step] = Field(default_factory=list, max_length=MAX_STEPS)


@dataclass
class Dataset:
    columns: list[str]
    rows: list[dict[str, str]]
    delimiter: str


def load_csv(data: bytes) -> Dataset:
    if not data or len(data) > MAX_BYTES:
        raise ValueError("O CSV deve ter entre 1 byte e 20 MB.")
    try:
        # UTF-8 with BOM is common in exported spreadsheets.
        decoded = data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError("Use um CSV codificado em UTF-8.") from exc
    if "\x00" in decoded:
        raise ValueError("O arquivo contém bytes nulos e não parece ser CSV.")
    try:
        delimiter = csv.Sniffer().sniff(decoded[:8192], delimiters=",;\t|").delimiter
    except csv.Error:
        delimiter = ","
    try:
        header = next(csv.reader(io.StringIO(decoded), delimiter=delimiter))
    except (csv.Error, StopIteration) as exc:
        raise ValueError("O CSV precisa de um cabeçalho.") from exc
    if not header or any(not name.strip() for name in header) or len(set(header)) != len(header):
        raise ValueError("Os nomes das colunas devem ser únicos e não vazios.")
    handle = tempfile.NamedTemporaryFile(suffix=".csv", delete=False)
    try:
        handle.write(data)
        handle.close()
        con = duckdb.connect(database=":memory:")
        try:
            con.execute("SELECT * FROM read_csv(?, all_varchar = true, sample_size = -1) LIMIT ?", [handle.name, MAX_ROWS + 1])
            columns = [x[0] for x in con.description]
            records = con.fetchall()
        finally:
            con.close()
    except duckdb.Error as exc:
        raise ValueError("Não foi possível ler o CSV. Confira o formato e as linhas.") from exc
    finally:
        os.unlink(handle.name)
    if len(records) > MAX_ROWS:
        raise ValueError("Limite de 50.000 linhas por arquivo.")
    if not columns or not any(columns):
        raise ValueError("O CSV precisa de um cabeçalho.")
    if len(set(columns)) != len(columns):
        raise ValueError("Os nomes das colunas devem ser únicos.")
    return Dataset(columns, [dict(zip(columns, ("" if x is None else str(x) for x in row))) for row in records], delimiter)


def transform(dataset: Dataset, recipe: Recipe) -> tuple[Dataset, list[dict[str, Any]]]:
    columns = dataset.columns.copy()
    rows = [row.copy() for row in dataset.rows]
    audit: list[dict[str, Any]] = []
    for index, step in enumerate(recipe.steps, 1):
        before = len(rows)
        changes = 0
        if step.op != "drop_duplicates" and (not step.column or step.column not in columns):
            raise ValueError(f"Etapa {index}: escolha uma coluna existente.")
        col = step.column
        if step.op in {"fill", "replace", "filter", "rename"} and step.value is None:
            raise ValueError(f"Etapa {index}: informe um valor.")
        if step.op == "replace" and step.replacement is None:
            raise ValueError(f"Etapa {index}: informe o novo valor.")
        if step.op == "rename":
            new = step.value.strip()  # type: ignore[union-attr]
            if not new or (new != col and new in columns):
                raise ValueError(f"Etapa {index}: novo nome vazio ou já existente.")
            columns[columns.index(col)] = new  # type: ignore[arg-type]
            for row in rows:
                row[new] = row.pop(col)  # type: ignore[arg-type]
            changes = len(rows) if new != col else 0
        elif step.op == "drop_duplicates":
            seen: set[tuple[str, ...]] = set()
            kept = []
            for row in rows:
                key = tuple(row[c] for c in columns)
                if key not in seen:
                    seen.add(key)
                    kept.append(row)
            changes = len(rows) - len(kept)
            rows = kept
        elif step.op == "filter":
            rows = [row for row in rows if step.value.casefold() in row[col].casefold()]  # type: ignore[union-attr,index]
            changes = before - len(rows)
        else:
            for row in rows:
                old = row[col]  # type: ignore[index]
                new = (
                    old.strip() if step.op == "trim" else
                    old.lower() if step.op == "lower" else
                    old.upper() if step.op == "upper" else
                    step.value if step.op == "fill" and not old.strip() else
                    step.replacement if step.op == "replace" and old == step.value else old
                )
                if new != old:
                    changes += 1
                    row[col] = new  # type: ignore[index,assignment]
        audit.append({"step": index, "op": step.op, "changes": changes, "rows_before": before, "rows_after": len(rows)})
    return Dataset(columns, rows, dataset.delimiter), audit


def to_csv(dataset: Dataset) -> str:
    output = io.StringIO(newline="")
    writer = csv.DictWriter(output, fieldnames=dataset.columns, lineterminator="\n")
    writer.writeheader()
    writer.writerows(dataset.rows)
    return "\ufeff" + output.getvalue()


def summary(dataset: Dataset, audit: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    return {"columns": dataset.columns, "rows": len(dataset.rows), "preview": dataset.rows[:PREVIEW_ROWS], "audit": audit or []}
