import { BRAND } from '../config/brand';

interface WatermarkProps {
  className?: string;
}

export function Watermark({ className }: WatermarkProps) {
  return (
    <div className={className ? `watermark ${className}` : 'watermark'}>
      {BRAND.credit}
    </div>
  );
}
