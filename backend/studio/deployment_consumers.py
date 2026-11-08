"""Include surviving analytical consumers in deployment removal previews."""

from studio.records import records


def read_consumers(db, datasets):
    versions = {
        version.id
        for version in records(db, 'dataset')
        if version.parent_id in datasets
    }
    laboratories = [
        lab.id
        for lab in records(db, 'laboratory')
        if {lab.data['datasetId'], lab.data.get('testDatasetId')} & versions
    ]
    dashboards = []
    for dashboard in records(db, 'dashboard'):
        references = set()
        for state in ['draft', 'published']:
            references.update((dashboard.data.get(state) or {}).get('datasetIds', []))
        if references & datasets:
            dashboards.append(dashboard.id)
    return {'laboratories': sorted(laboratories), 'dashboards': sorted(dashboards)}
