import test from 'node:test';
import assert from 'node:assert/strict';
import { tramiteDateErrors } from '../src/tramite-dates.js';

const today = '2026-12-07';
const cases = [
  [
    "apertura hoy, expediente abierto",
    "2026-12-07",
    "",
    []
  ],
  [
    "apertura y cierre el mismo día",
    "2026-12-07",
    "2026-12-07",
    []
  ],
  [
    "expediente histórico",
    "1980-01-01",
    "1985-02-28",
    []
  ],
  [
    "29 de febrero bisiesto",
    "2024-02-29",
    "2024-03-01",
    []
  ],
  [
    "29 de febrero no bisiesto",
    "2025-02-29",
    "",
    [
      "openDate"
    ]
  ],
  [
    "30 de febrero",
    "2026-02-30",
    "",
    [
      "openDate"
    ]
  ],
  [
    "31 de abril",
    "2026-01-01",
    "2026-04-31",
    [
      "closeDate"
    ]
  ],
  [
    "mes 13",
    "2026-13-01",
    "",
    [
      "openDate"
    ]
  ],
  [
    "día cero",
    "2026-01-00",
    "",
    [
      "openDate"
    ]
  ],
  [
    "apertura futura",
    "2026-12-08",
    "",
    [
      "openDate"
    ]
  ],
  [
    "cierre futuro permitido",
    "2026-12-07",
    "2026-12-08",
    []
  ],
  [
    "cierre futuro en año bisiesto",
    "2026-12-07",
    "2028-02-29",
    []
  ],
  [
    "cierre futuro inexistente",
    "2026-12-07",
    "2027-02-29",
    ["closeDate"]
  ],
  [
    "cierre anterior",
    "2026-12-07",
    "2026-12-06",
    [
      "closeDate"
    ]
  ],
  [
    "apertura obligatoria",
    "",
    "",
    [
      "openDate"
    ]
  ],
  [
    "fecha fuera del rango MySQL",
    "0999-12-31",
    "",
    [
      "openDate"
    ]
  ],
  [
    "límite inferior MySQL",
    "1000-01-01",
    "",
    []
  ],
  [
    "texto extra",
    "2026-12-07T00:00:00Z",
    "",
    [
      "openDate"
    ]
  ],
  [
    "formato incompleto",
    "2026-1-01",
    "",
    [
      "openDate"
    ]
  ],
  [
    "cierre nulo válido",
    "2026-12-07",
    null,
    []
  ],
  [
    "tipo numérico inválido",
    20261207,
    "",
    [
      "openDate"
    ]
  ],
  [
    "cierre booleano inválido",
    "2026-12-07",
    false,
    [
      "closeDate"
    ]
  ],
  [
    "ambas inválidas",
    "2026-02-30",
    "2026-04-31",
    [
      "openDate",
      "closeDate"
    ]
  ]
];

for (const [name, open, close, expected] of cases) {
 test(name, () => assert.deepEqual(Object.keys(tramiteDateErrors(open,close,today)),expected));
}
