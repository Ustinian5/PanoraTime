import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import type { Viewpoint } from '../types';

export type PanoramaViewerHandle = {
  lookAt: (viewpoint: Viewpoint) => void;
  capture: (viewpoint: Viewpoint, options?: { width?: number; height?: number }) => Promise<string>;
};

type PanoramaViewerProps = {
  imageSrc?: string;
  initialViewpoint?: Viewpoint;
};

const DEFAULT_VIEWPOINT: Viewpoint = { yaw: 0, pitch: 0, fov: 76 };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function applyViewpoint(camera: THREE.PerspectiveCamera, viewpoint: Viewpoint) {
  camera.fov = clamp(viewpoint.fov, 46, 92);
  camera.updateProjectionMatrix();

  const phi = THREE.MathUtils.degToRad(90 - clamp(viewpoint.pitch, -72, 72));
  const theta = THREE.MathUtils.degToRad(viewpoint.yaw);
  const target = new THREE.Vector3(
    500 * Math.sin(phi) * Math.cos(theta),
    500 * Math.cos(phi),
    500 * Math.sin(phi) * Math.sin(theta)
  );
  camera.lookAt(target);
}

export const PanoramaViewer = forwardRef<PanoramaViewerHandle, PanoramaViewerProps>(
  ({ imageSrc, initialViewpoint = DEFAULT_VIEWPOINT }, ref) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const materialRef = useRef<THREE.MeshBasicMaterial | null>(null);
    const viewpointRef = useRef<Viewpoint>(initialViewpoint);
    const dragRef = useRef({ active: false, x: 0, y: 0 });

    useImperativeHandle(ref, () => ({
      lookAt(viewpoint) {
        viewpointRef.current = { ...viewpoint };
        const camera = cameraRef.current;
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        if (camera && renderer && scene) {
          applyViewpoint(camera, viewpointRef.current);
          renderer.render(scene, camera);
        }
      },
      async capture(viewpoint, options = {}) {
        const camera = cameraRef.current;
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        if (!camera || !renderer || !scene) {
          return '';
        }
        const previous = { ...viewpointRef.current };
        const previousAspect = camera.aspect;
        const previousSize = renderer.getSize(new THREE.Vector2());
        const previousPixelRatio = renderer.getPixelRatio();
        const captureWidth = options.width ?? previousSize.x;
        const captureHeight = options.height ?? previousSize.y;

        renderer.setPixelRatio(1);
        renderer.setSize(captureWidth, captureHeight, true);
        camera.aspect = captureWidth / Math.max(captureHeight, 1);
        applyViewpoint(camera, viewpoint);
        renderer.render(scene, camera);
        const snapshot = renderer.domElement.toDataURL('image/png');
        viewpointRef.current = previous;
        renderer.setPixelRatio(previousPixelRatio);
        renderer.setSize(previousSize.x, previousSize.y, true);
        camera.aspect = previousAspect;
        applyViewpoint(camera, previous);
        renderer.render(scene, camera);
        return snapshot;
      }
    }));

    useEffect(() => {
      const container = containerRef.current;
      if (!container) {
        return;
      }

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(
        initialViewpoint.fov,
        container.clientWidth / Math.max(container.clientHeight, 1),
        1,
        1100
      );
      const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(container.clientWidth, container.clientHeight);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      container.appendChild(renderer.domElement);

      const geometry = new THREE.SphereGeometry(500, 80, 48);
      geometry.scale(-1, 1, 1);
      const material = new THREE.MeshBasicMaterial({ color: '#d8e7ff' });
      const mesh = new THREE.Mesh(geometry, material);
      scene.add(mesh);

      rendererRef.current = renderer;
      cameraRef.current = camera;
      sceneRef.current = scene;
      materialRef.current = material;
      applyViewpoint(camera, viewpointRef.current);

      let animation = 0;
      const render = () => {
        renderer.render(scene, camera);
        animation = window.requestAnimationFrame(render);
      };
      render();

      const resize = () => {
        const width = container.clientWidth;
        const height = Math.max(container.clientHeight, 1);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
      };
      window.addEventListener('resize', resize);

      const onPointerDown = (event: PointerEvent) => {
        dragRef.current = { active: true, x: event.clientX, y: event.clientY };
        renderer.domElement.setPointerCapture(event.pointerId);
      };
      const onPointerMove = (event: PointerEvent) => {
        if (!dragRef.current.active) {
          return;
        }
        const dx = event.clientX - dragRef.current.x;
        const dy = event.clientY - dragRef.current.y;
        dragRef.current = { active: true, x: event.clientX, y: event.clientY };
        viewpointRef.current = {
          ...viewpointRef.current,
          yaw: viewpointRef.current.yaw - dx * 0.12,
          pitch: clamp(viewpointRef.current.pitch + dy * 0.12, -68, 68)
        };
        applyViewpoint(camera, viewpointRef.current);
      };
      const onPointerUp = (event: PointerEvent) => {
        dragRef.current.active = false;
        if (renderer.domElement.hasPointerCapture(event.pointerId)) {
          renderer.domElement.releasePointerCapture(event.pointerId);
        }
      };
      const onWheel = (event: WheelEvent) => {
        event.preventDefault();
        viewpointRef.current = {
          ...viewpointRef.current,
          fov: clamp(viewpointRef.current.fov + event.deltaY * 0.03, 48, 92)
        };
        applyViewpoint(camera, viewpointRef.current);
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerup', onPointerUp);
      renderer.domElement.addEventListener('pointercancel', onPointerUp);
      renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

      return () => {
        window.cancelAnimationFrame(animation);
        window.removeEventListener('resize', resize);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('pointercancel', onPointerUp);
        renderer.domElement.removeEventListener('wheel', onWheel);
        geometry.dispose();
        material.dispose();
        renderer.dispose();
        container.removeChild(renderer.domElement);
      };
    }, [initialViewpoint.fov]);

    useEffect(() => {
      if (!imageSrc || !materialRef.current) {
        return;
      }
      const loader = new THREE.TextureLoader();
      loader.load(imageSrc, (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        if (materialRef.current?.map) {
          materialRef.current.map.dispose();
        }
        if (materialRef.current) {
          materialRef.current.map = texture;
          materialRef.current.color.set('#ffffff');
          materialRef.current.needsUpdate = true;
        }
      });
    }, [imageSrc]);

    return (
      <div className="panorama-shell">
        <div className="panorama-viewer" ref={containerRef} />
        <div className="viewer-hint">拖动查看四周 · 滚轮缩放 · 点击推荐视角自动转向</div>
      </div>
    );
  }
);

PanoramaViewer.displayName = 'PanoramaViewer';
