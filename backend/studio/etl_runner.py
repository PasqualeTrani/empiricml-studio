"""Container entrypoint: compile the requested graph without intermediate materialization."""

import json
from pathlib import Path

from studio.etl_graph import compile_graph
from studio.serialization import json_safe


def main():
    payload = json.loads(Path('/inputs/request.json').read_text())
    try:
        if payload['kind'] == 'etl-schemas':
            from studio.etl_analysis import analyze_graph

            result = analyze_graph(
                payload['definition'], payload['datasets'], payload['issues']
            )
        else:
            frame, disconnected = compile_graph(
                payload['definition'],
                payload['datasets'],
                payload['nodeId'],
                payload.get('models'),
            )
            if payload['kind'] == 'etl-preview':
                preview = frame.limit(5).collect()
                result = {
                    'columns': [
                        {'name': name, 'type': str(dtype)}
                        for name, dtype in preview.schema.items()
                    ],
                    'rows': json_safe(preview.to_dicts()),
                    'disconnected': disconnected,
                }
            else:
                frame.sink_parquet('/result/result.parquet')
                result = {}
        response = {'result': result}
    except Exception as error:
        response = {'error': str(error)[:16000]}
    Path('/result/result.json').write_text(json.dumps(json_safe(response)))


if __name__ == '__main__':
    main()
