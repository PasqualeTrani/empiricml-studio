"""Visual ETL operation catalog; form metadata is also the parameter allowlist."""


def field(name, label, kind='text', default=None):
    return {
        'name': name,
        'label': label,
        'type': kind,
        'default': default,
        'options': None,
    }


def select_field(name, label, default, options):
    return {**field(name, label, 'select', default), 'options': options}


COLUMNS = field('columns', 'Colonne (in ordine)', 'columns', [])
ORDER = field(
    'orderBy', 'Ordina per (obbligatorio per operazioni ordinate)', 'columns', []
)
ALIAS = field('alias', 'Colonna risultante')
COLUMN = field('column', 'Colonna', 'column')
AGGREGATES = [
    'count',
    'n_unique',
    'sum',
    'mean',
    'median',
    'min',
    'max',
    'std',
    'first',
    'last',
]
TYPES = [
    'Int64',
    'Int32',
    'Float64',
    'Float32',
    'String',
    'Boolean',
    'Date',
    'Datetime',
    'Time',
]
OPERATIONS = [
    ('extract', 'Estrai', 'source', []),
    (
        'pipeline',
        'Pipeline',
        'model',
        [
            field('pipelineId', 'Pipeline'),
            field('predictionColumn', 'Colonna previsione', 'text', 'prediction'),
        ],
    ),
    ('select', 'Seleziona colonne', 'columns', [COLUMNS]),
    ('drop', 'Elimina colonne', 'columns', [COLUMNS]),
    (
        'rename',
        'Rinomina colonne',
        'columns',
        [field('mapping', 'Rinomina', 'mapping', [])],
    ),
    (
        'cast',
        'Converti tipo',
        'columns',
        [COLUMNS, select_field('dtype', 'Tipo', 'String', TYPES)],
    ),
    (
        'filter',
        'Filtra righe',
        'filter',
        [
            field(
                'predicate',
                'Condizione',
                'expression',
                {'op': 'eq', 'args': [{'column': ''}, {'literal': ''}]},
            )
        ],
    ),
    (
        'calculate',
        'Calcola colonna',
        'columns',
        [
            ALIAS,
            field(
                'expression',
                'Calcolo',
                'expression',
                {'op': 'add', 'args': [{'column': ''}, {'literal': 0}]},
            ),
        ],
    ),
    ('drop_nulls', 'Elimina righe con null', 'missing', [COLUMNS]),
    (
        'fill',
        'Sostituisci null / NaN',
        'missing',
        [
            COLUMNS,
            select_field(
                'strategy', 'Strategia', 'value', ['value', 'forward', 'backward']
            ),
            field('value', 'Valore', 'literal', 0),
            field('nan', 'Sostituisci anche NaN', 'boolean', False),
            ORDER,
        ],
    ),
    (
        'text',
        'Trasforma testo',
        'text',
        [
            COLUMN,
            ALIAS,
            select_field(
                'action',
                'Operazione',
                'lower',
                ['lower', 'upper', 'trim', 'replace', 'extract', 'split', 'concat'],
            ),
            field('pattern', 'Pattern / separatore', 'text', ''),
            field('replacement', 'Sostituzione', 'text', ''),
            field('group', 'Gruppo regex', 'number', 1),
            COLUMNS,
        ],
    ),
    (
        'date',
        'Trasforma datetime',
        'date',
        [
            COLUMN,
            ALIAS,
            select_field(
                'action',
                'Operazione',
                'parse',
                [
                    'parse',
                    'year',
                    'month',
                    'day',
                    'weekday',
                    'hour',
                    'minute',
                    'second',
                    'difference',
                    'truncate',
                    'convert_timezone',
                    'replace_timezone',
                ],
            ),
            field('format', 'Formato di parsing', 'text', '%Y-%m-%d'),
            field('other', 'Seconda colonna', 'column'),
            select_field(
                'unit',
                'Unità differenza',
                'days',
                ['days', 'hours', 'minutes', 'seconds'],
            ),
            field('every', 'Intervallo troncamento', 'text', '1d'),
            field('timezone', 'Fuso orario', 'text', 'UTC'),
        ],
    ),
    (
        'sort',
        'Ordina righe',
        'rows',
        [
            COLUMNS,
            field('descending', 'Decrescente', 'boolean', False),
            field('nullsLast', 'Null in fondo', 'boolean', True),
        ],
    ),
    (
        'slice',
        'Limite / intervallo righe',
        'rows',
        [
            ORDER,
            field('offset', 'Inizio', 'number', 0),
            field('length', 'Numero righe', 'number', 100),
        ],
    ),
    (
        'unique',
        'Deduplica',
        'rows',
        [
            COLUMNS,
            select_field('keep', 'Mantieni', 'first', ['first', 'last', 'none']),
            ORDER,
        ],
    ),
    (
        'join',
        'Join',
        'join',
        [
            select_field(
                'how',
                'Tipo',
                'inner',
                ['inner', 'left', 'right', 'full', 'semi', 'anti', 'cross', 'asof'],
            ),
            field('leftOn', 'Chiavi sinistre', 'columns', []),
            field('rightOn', 'Chiavi destre', 'columns', []),
            field('coalesce', 'Unisci chiavi omonime', 'boolean', False),
        ],
    ),
    (
        'union',
        'Append',
        'join',
        [select_field('mode', 'Schema', 'vertical', ['vertical', 'diagonal'])],
    ),
    (
        'aggregate',
        'Aggrega',
        'aggregate',
        [
            field('groupBy', 'Raggruppa per', 'columns', []),
            field('aggregations', 'Aggregazioni', 'aggregations', []),
            ORDER,
        ],
    ),
    (
        'pivot',
        'Pivot',
        'reshape',
        [
            field('index', 'Indice', 'columns', []),
            field('on', 'Colonna pivot', 'column'),
            field('values', 'Valori', 'column'),
            field('onValues', 'Valori che definiscono le colonne', 'literals', []),
            select_field('aggregate', 'Aggregazione', 'sum', AGGREGATES),
            ORDER,
        ],
    ),
    (
        'unpivot',
        'Unpivot',
        'reshape',
        [
            field('index', 'Indice', 'columns', []),
            COLUMNS,
            field('variableName', 'Nome colonna variabile', 'text', 'variable'),
            field('valueName', 'Nome colonna valore', 'text', 'value'),
        ],
    ),
    ('explode', 'Espandi liste', 'reshape', [COLUMNS]),
    (
        'window',
        'Funzione finestra',
        'window',
        [
            COLUMN,
            ALIAS,
            select_field(
                'action',
                'Funzione',
                'lag',
                [
                    'lag',
                    'lead',
                    'rank',
                    'dense_rank',
                    'cum_sum',
                    'cum_min',
                    'cum_max',
                    'cum_prod',
                    'cum_count',
                    'rolling_mean',
                ],
            ),
            field('groupBy', 'Partiziona per', 'columns', []),
            ORDER,
            field('offset', 'Lag / lead', 'number', 1),
            field('size', 'Dimensione finestra', 'number', 3),
        ],
    ),
    ('custom_function', 'Funzione Custom', 'custom', []),
]


def etl_catalog():
    return [
        {'operation': operation, 'label': label, 'category': category, 'fields': fields}
        for operation, label, category, fields in OPERATIONS
    ]


def parameters(operation, values):
    if operation == 'custom_function':
        from studio.custom_code import parameters as custom_parameters

        return custom_parameters(values)
    return catalog_parameters(operation, values)


def catalog_parameters(operation, values):
    item = next(
        (item for item in etl_catalog() if item['operation'] == operation), None
    )
    if item is None:
        raise ValueError('operation: unknown transformation')
    if operation == 'extract':
        return values
    fields = item['fields']
    if set(values) - {field['name'] for field in fields}:
        raise ValueError('parameters: unsupported field')
    result = {field['name']: field['default'] for field in fields}
    result.update(values)
    for field in fields:
        value = result[field['name']]
        if field['type'] == 'select' and value not in field['options']:
            raise ValueError(f'{field["name"]}: select a supported value')
        if field['type'] == 'number' and (type(value) is not int or value < 0):
            raise ValueError(f'{field["name"]}: use a nonnegative integer')
        if field['type'] in {
            'columns',
            'literals',
            'mapping',
            'aggregations',
        } and not isinstance(value, list):
            raise ValueError(f'{field["name"]}: expected a list')
    if (
        operation
        in {'select', 'drop', 'cast', 'fill', 'sort', 'unique', 'explode', 'unpivot'}
        and not result['columns']
    ):
        raise ValueError('columns: select at least one column')
    return result
