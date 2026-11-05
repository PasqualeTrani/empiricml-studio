"""Bound rendered output while preserving the complete Jupyter Session protocol."""

import inspect
import json
import os

OUTPUT_TYPES = {
    'stream',
    'display_data',
    'execute_result',
    'error',
    'update_display_data',
}


class OutputBudget:
    def __init__(self, session):
        self.send = session.send
        self.signature = inspect.signature(session.send)
        self.used = {}
        self.limit = int(os.environ.get('STUDIO_OUTPUT_BYTES', str(8 * 1024 * 1024)))
        session.send = self.bounded_send

    def bounded_send(self, *args, **kwargs):
        arguments = self.signature.bind(*args, **kwargs).arguments
        message = arguments['msg_or_type']
        message_type = (
            message if isinstance(message, str) else message['header']['msg_type']
        )
        if message_type not in OUTPUT_TYPES:
            return self.send(*args, **kwargs)
        parent = arguments.get('parent') or {}
        if isinstance(message, dict):
            parent = message.get('parent_header', parent)
        request = parent.get('header', parent).get('msg_id', '')
        size = output_size(arguments)
        previous = self.used.get(request, 0)
        self.used[request] = previous + size
        if len(self.used) > 2000:
            self.used.pop(next(iter(self.used)))
        if previous >= self.limit:
            return None
        if previous + size > self.limit:
            arguments.pop('buffers', None)
            arguments['parent'] = parent
            arguments['msg_or_type'] = 'stream'
            arguments['content'] = {
                'name': 'stderr',
                'text': f'\nStudio output budget reached ({self.limit} bytes). Reduce displayed output and run the cell again.\n',
            }
            return self.send(**arguments)
        return self.send(*args, **kwargs)


def output_size(arguments):
    content = arguments.get('content')
    if content is None and isinstance(arguments['msg_or_type'], dict):
        content = arguments['msg_or_type'].get('content')
    return len(json.dumps(content, default=str).encode()) + sum(
        len(buffer) for buffer in arguments.get('buffers', []) or []
    )
