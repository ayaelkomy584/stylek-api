import { Body, Controller, Get, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { IsArray, IsISO8601, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { Public } from '../../common/decorators/public.decorator';
import { PublicPageService } from './public-page.service';
import { PublicRateLimitGuard } from '../../common/guards/public-rate-limit.guard';

class TicketDto {
  @IsString()
  @Length(2, 80)
  name!: string;

  @IsOptional()
  @IsUUID()
  serviceId?: string;

  /** Several services on one ticket; the first is the primary. */
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  serviceIds?: string[];
}

class GuestBookingDto {
  @IsString()
  @Length(2, 80)
  name!: string;

  @IsString()
  @Length(6, 20)
  phone!: string;

  @IsUUID()
  serviceId!: string;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  serviceIds?: string[];

  @IsISO8601()
  startsAt!: string;
}

/** The page a printed code opens. Served outside the api prefix, at /b/<branch-id>. */
@ApiTags('public')
@Controller('b')
export class BranchPageController {
  constructor(private readonly pages: PublicPageService) {}

  @Public()
  @Get(':branchId')
  @ApiOperation({ summary: 'The branch page: name, logo, photos, address, hours, services and the two actions' })
  async page(@Param('branchId') branchId: string, @Res() res: Response) {
    const { html, live, slug } = await this.pages.page(branchId);
    // A card printed before slugs carries the UUID. It still lands, and lands on
    // the address the next card will print, so the two never drift apart.
    if (live && slug && branchId !== slug) {
      res.redirect(301, `/b/${slug}`);
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60');
    // A branch that is gone answers as gone, with the same readable sentence,
    // so a client following an old code is not told the page still works.
    res.status(live ? 200 : 404).send(html);
  }

  @Public()
  @Get(':branchId/card')
  @ApiOperation({ summary: 'The print sheet: the card at its real size, and one button' })
  async card(@Param('branchId') branchId: string, @Res() res: Response) {
    const { html, live, slug } = await this.pages.cardPage(branchId);
    if (live && slug && branchId !== slug) {
      res.redirect(301, `/b/${slug}/card`);
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.status(live ? 200 : 404).send(html);
  }
}

@ApiTags('public')
@Controller('public/branches')
export class PublicPageController {
  constructor(private readonly pages: PublicPageService) {}

  @Public()
  @Get(':branchId/qr.png')
  @ApiProduces('image/png')
  @ApiOperation({
    summary: 'The branch QR as a PNG: pure black on white, four-module margin, 1024px unless size says otherwise',
  })
  async qr(@Param('branchId') branchId: string, @Query('size') size: string | undefined, @Res() res: Response) {
    const { buffer } = await this.pages.qrPng(branchId, size ? Number(size) : undefined);
    res.setHeader('Content-Type', 'image/png');
    // A public image with nothing secret in it: any page may show or save it.
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.status(200).send(buffer);
  }

  @Public()
  @Get(':branchId/card.png')
  @ApiProduces('image/png')
  @ApiOperation({
    summary: 'The printed card: the branch code with the centre logo inside it, the booking sentence and the page address',
  })
  async card(
    @Param('branchId') branchId: string,
    @Query('mm') widthMm: string | undefined,
    @Res() res: Response,
  ) {
    const { buffer } = await this.pages.cardPng(branchId, widthMm ? Number(widthMm) : undefined);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.status(200).send(buffer);
  }

  @Public()
  @UseGuards(new PublicRateLimitGuard(10, 10 * 60 * 1000))
  @Post(':branchId/booking')
  @ApiOperation({
    summary: 'Book from the branch page with a name and a phone and nothing else, no account',
  })
  book(@Param('branchId') branchId: string, @Body() dto: GuestBookingDto) {
    return this.pages.guestBooking(branchId, dto);
  }

  @Public()
  @UseGuards(new PublicRateLimitGuard(20, 10 * 60 * 1000))
  @Post(':branchId/queue/ticket')
  @ApiOperation({
    summary: 'Take a queue ticket from the branch page: a typed name, no account, no booking',
  })
  ticket(@Param('branchId') branchId: string, @Body() dto: TicketDto) {
    return this.pages.takeTicket(branchId, dto);
  }
}
