FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl libgomp1 && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL https://github.com/conda-forge/miniforge/releases/download/26.9.4-1/Miniforge3-26.9.4-1-Linux-x86_64.sh -o /tmp/miniforge.sh \
    && echo '571b410272cc434f28bc6c5c49ca8ffd4a4d1bcba9f57f1b6baccdb46446cfcc  /tmp/miniforge.sh' | sha256sum -c - \
    && bash /tmp/miniforge.sh -b -p /opt/conda && rm /tmp/miniforge.sh \
    && /opt/conda/bin/conda create -y -p /opt/base python=3.12.16 pip \
    && /opt/conda/bin/conda clean --tarballs --index-cache --yes
COPY notebook/base-requirements.txt /opt/studio/base-requirements.txt
RUN /opt/base/bin/python -m pip install --no-cache-dir -r /opt/studio/base-requirements.txt \
    && /opt/base/bin/python -m pip check \
    && chmod -R a+rX /opt
COPY --chmod=0755 notebook/studio_kernel /opt/studio/studio_kernel
COPY --chmod=0644 notebook/studio_kernel/studio_data.py notebook/install_environment.py /opt/studio/
COPY --chmod=0755 notebook/studio_datascript /opt/studio/studio_datascript
USER 1000:1000
WORKDIR /work
CMD ["/opt/base/bin/python", "-m", "studio_kernel"]
