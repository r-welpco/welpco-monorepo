import { IsIn } from 'class-validator';

const palettes = ['classic', 'ocean', 'sunset', 'botanical', 'lavender', 'minimal'] as const;

export class CalendarPaletteDto {
  @IsIn(palettes)
  palette!: (typeof palettes)[number];
}
