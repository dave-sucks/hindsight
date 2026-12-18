import Link from "next/link";

const FooterLink = ({ text, linkText, href }: FooterLinkProps) => {
    return (
        <div className="text-center pt-4">
            <p className="text-sm text-muted-foreground">
                {text}{` `}
                <Link href={href} className="font-medium text-foreground underline-offset-4 hover:underline">
                    {linkText}
                </Link>
            </p>
        </div>
    )
}
export default FooterLink
