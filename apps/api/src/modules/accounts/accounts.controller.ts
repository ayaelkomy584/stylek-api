import { Body, Controller, Get, Patch, Post, Delete} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsIn, IsISO8601, IsOptional, IsString, Length, MinLength } from 'class-validator';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { ACCOUNT_DELETE_REASONS, AccountsService, type AccountDeleteReason } from './accounts.service';

class SignupRequestDto {
  @IsString()
  @MinLength(7)
  phone!: string;

  /** Required now: the verification code goes to this address. */
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsIn(['customer', 'business'])
  accountType?: 'customer' | 'business';
}

class SignupVerifyDto {
  @IsString()
  @MinLength(7)
  phone!: string;

  @IsString()
  @MinLength(4)
  code!: string;

  @IsString()
  @Length(2, 60)
  firstName!: string;

  @IsString()
  @Length(2, 60)
  lastName!: string;

  @IsOptional()
  @IsIn(['male', 'female', 'unspecified'])
  gender?: 'male' | 'female' | 'unspecified';

  @IsOptional()
  @IsISO8601()
  dateOfBirth?: string;

  @IsOptional()
  @IsString()
  @Length(2, 40)
  inviteCode?: string;

  /** The centre's own code, if a customer signed up with one. */
  @IsOptional()
  @IsString()
  @Length(4, 12)
  centreInviteCode?: string;
}

class DeleteAccountDto {
  /** The phone on the account, typed back exactly. */
  @IsString()
  @Length(7, 20)
  confirmPhone!: string;

  /** Why, from a fixed set so it can be counted. Optional: leaving is never blocked. */
  @IsOptional()
  @IsIn(ACCOUNT_DELETE_REASONS)
  reason?: AccountDeleteReason;

  /** Anything else they want to say. Optional, and capped so a log stays readable. */
  @IsOptional()
  @IsString()
  @Length(0, 500)
  reasonNote?: string;
}

class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  fullName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;
}

class PhoneChangeRequestDto {
  @IsString()
  @MinLength(7)
  phone!: string;
}

class PhoneChangeVerifyDto {
  @IsString()
  @MinLength(7)
  phone!: string;

  @IsString()
  @MinLength(4)
  code!: string;
}

@ApiTags('accounts')
@Controller()
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Public()
  @Post('auth/register/request')
  @ApiOperation({
    summary: 'Start signup: send the verification code to an e-mail address',
    description:
      'The e-mail is required and is where the code goes. The phone stays the login identity. The console channel echoes the code in development when SMTP is not configured.',
  })
  requestSignup(@Body() dto: SignupRequestDto) {
    return this.accounts.requestSignupCode(dto.phone, { email: dto.email, accountType: dto.accountType });
  }

  @Public()
  @Post('auth/register/verify')
  @ApiOperation({ summary: 'Finish signup: verify the code, create the account and return tokens' })
  verifySignup(@Body() dto: SignupVerifyDto) {
    return this.accounts.verifySignup(dto);
  }

  @Get('users/me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'My profile' })
  me(@CurrentUser() user: RequestUser) {
    return this.accounts.getProfile(user.id);
  }

  @Delete('users/me')
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Delete your own account',
    description:
      'Requires the phone number sent back exactly. An account that still owns a business is refused until that business is deleted.',
  })
  deleteMe(@CurrentUser() user: RequestUser, @Body() dto: DeleteAccountDto) {
    return this.accounts.deleteAccount(user.id, dto);
  }

  @Patch('users/me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Update my name or e-mail' })
  update(@CurrentUser() user: RequestUser, @Body() dto: UpdateProfileDto) {
    return this.accounts.updateProfile(user.id, dto);
  }

  @Post('users/me/phone/request')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Ask for a code on the new phone number' })
  requestPhone(@CurrentUser() user: RequestUser, @Body() dto: PhoneChangeRequestDto) {
    return this.accounts.requestPhoneChange(user.id, dto.phone);
  }

  @Post('users/me/phone/verify')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Confirm the new phone number; every existing session is revoked' })
  verifyPhone(@CurrentUser() user: RequestUser, @Body() dto: PhoneChangeVerifyDto) {
    return this.accounts.verifyPhoneChange(user.id, dto.phone, dto.code);
  }
}
